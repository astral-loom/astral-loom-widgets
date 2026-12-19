import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useState, useEffect } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import {
  CopyButton,
  EmptyState,
  Heading,
  Skeleton,
  StatusBadge,
  TruncatedKey,
} from '../primitives';
import type { HeadingLevel } from '../primitives';
import { STELLAR_DECIMALS, formatStellarAmount } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
import { VirtualList } from '../primitives/VirtualList';
import { useLoomData } from '../data/LoomDataProvider';
import { ErrorIcon, NetworkIcon } from './StatusIcons';
import './BalanceCard.css';

export interface BalanceCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  /**
   * A pre-configured Horizon client to use instead of building one from
   * `horizonUrl` / `network` (for example one behind an authenticated proxy, or
   * shared with the rest of the app). When given, `horizonUrl` is ignored.
   */
  horizonServer?: Horizon.Server;
  className?: string;
  /**
   * Render only the balance rows that are scrolled into view (plus a small
   * buffer) inside a scrollable list. Useful for accounts with 100+ trustlines.
   * Off by default, which renders every row.
   */
  virtualized?: boolean;
  /** Height in px of the scrollable balance list when `virtualized` is on (default 320). */
  maxHeight?: number;
  headingLevel?: HeadingLevel;
}

type Balance = NonNullable<Horizon.AccountResponse['balances']>[number];

function assetLabel(balance: Balance): string {
  if (balance.asset_type === 'native') return 'XLM';
  if ('asset_code' in balance) return sanitizeDisplayText(balance.asset_code, 12);
  return 'LP Shares';
}

function balanceKey(balance: Balance): string {
  if (balance.asset_type === 'native') return 'native';
  if ('asset_code' in balance && 'asset_issuer' in balance) {
    return `${balance.asset_code}:${balance.asset_issuer}`;
  }
  if ('liquidity_pool_id' in balance) {
    return `lp:${balance.liquidity_pool_id}`;
  }
  return 'unknown';
}

/** Fixed row height used by the virtualized list, in px. */
const BALANCE_ROW_HEIGHT = 56;
const DEFAULT_LIST_MAX_HEIGHT = 320;
const VIRTUAL_ROW_STYLE: React.CSSProperties = {
  height: BALANCE_ROW_HEIGHT,
  boxSizing: 'border-box',
};

interface BalanceRowProps {
  balance: Balance;
  /** 1-based position and list size, set only when the list is virtualized. */
  position?: number;
  setSize?: number;
}

/**
 * One balance row. Memoized so state changes elsewhere in the card (such as
 * the Copy button) do not re-render every row.
 */
const BalanceRow = React.memo(function BalanceRow({
  balance,
  position,
  setSize,
}: BalanceRowProps): React.ReactElement {
  const code = assetLabel(balance);
  const issuer = 'asset_issuer' in balance ? balance.asset_issuer : undefined;
  const virtual = position !== undefined;
  return (
    <li
      className="loom-balance-item"
      aria-posinset={position}
      aria-setsize={setSize}
      style={virtual ? VIRTUAL_ROW_STYLE : undefined}
    >
      <div className="loom-balance-asset">
        <strong>{code}</strong>
        {issuer && <TruncatedKey value={issuer} className="loom-balance-issuer" />}
      </div>
      <span className="loom-balance-amount">
        {formatStellarAmount(balance.balance, {
          minDecimals: STELLAR_DECIMALS,
          trimTrailingZeros: false,
        })}
      </span>
    </li>
  );
});

export function BalanceCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  horizonServer,
  className = '',
  virtualized = false,
  maxHeight = DEFAULT_LIST_MAX_HEIGHT,
  headingLevel = 3,
}: BalanceCardProps): React.ReactElement {
  const [balances, setBalances] = useState<Balance[]>([]);
  // Start in the loading state for a valid key so the first paint never says
  // "No balances found." before the fetch has started.
  const [loading, setLoading] = useState<boolean>(() => StrKey.isValidEd25519PublicKey(publicKey));
  const [error, setError] = useState<string | null>(null);
  const loomData = useLoomData();
  const cache = loomData?.cache;
  const staleTimeMs = loomData?.staleTimeMs;

  useEffect(() => {
    if (!publicKey) {
      setBalances([]);
      setError('No Stellar public key provided.');
      setLoading(false);
      return;
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setBalances([]);
      setError('Invalid Stellar public key.');
      setLoading(false);
      return;
    }

    if (cache) {
      // Shared path: sibling widgets with the same key reuse one request and cached data.
      const resource = `balances@${horizonUrl ?? ''}`;
      return cache.subscribe<Balance[]>(
        { resource, publicKey, network },
        async () => {
          const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
          const account = await withExponentialRetry(() =>
            server.accounts().accountId(publicKey).call(),
          );
          return account.balances;
        },
        (snap) => {
          if (snap.data) {
            setBalances(snap.data);
            setError(null);
          } else {
            setBalances([]);
            setError(snap.error ? snap.error.message : null);
          }
          setLoading(snap.isLoading);
        },
        { staleTimeMs },
      );
    }

    const controller = new AbortController();
    const { signal } = controller;
    async function fetchBalances() {
      setLoading(true);
      setError(null);

      try {
        const server =
          horizonServer ?? new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
        // A widget-owned client is cancelled through its interceptors. An injected
        // client is shared with the host app and is never modified: an abort only
        // stops this widget waiting on it (withExponentialRetry races the signal).
        if (!horizonServer) cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(
          () => server.accounts().accountId(publicKey).call(),
          { signal },
        );

        if (!signal.aborted) {
          setBalances(account.balances);
        }
      } catch (err: unknown) {
        if (!signal.aborted) {
          const errorMsg = err instanceof Error ? err.message : 'Failed to fetch balances';
          setError(errorMsg);
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchBalances();

    return () => {
      controller.abort();
    };
  }, [publicKey, network, horizonUrl, horizonServer, cache, staleTimeMs]);

  return (
    <div className={`loom-balance-card astral-balance-card ${className}`.trim()}>
      <div className="loom-balance-header">
        <Heading level={headingLevel}>Account Balance</Heading>
        <StatusBadge variant="accent" className={`loom-network-pill loom-network-pill-${network}`}>
          <NetworkIcon />
          <span>{network}</span>
        </StatusBadge>
      </div>

      {publicKey && (
        <div className="loom-balance-key-row">
          <TruncatedKey value={publicKey} className="loom-balance-key" />
          <CopyButton value={publicKey} className="loom-copy-btn" ariaLabel="Copy public key" />
        </div>
      )}

      {loading && <Skeleton as="p" label="Loading balances..." className="loom-balance-status" />}

      {error && (
        <EmptyState variant="error" className="loom-balance-error">
          <ErrorIcon />
          <span>{error}</span>
        </EmptyState>
      )}

      {!loading && !error && balances.length === 0 && (
        <EmptyState as="p" className="loom-balance-status">
          No balances found.
        </EmptyState>
      )}

      {!loading && !error && balances.length > 0 && !virtualized && (
        <ul className="loom-balance-list">
          {balances.map((b) => (
            <BalanceRow key={balanceKey(b)} balance={b} />
          ))}
        </ul>
      )}

      {!loading && !error && balances.length > 0 && virtualized && (
        <VirtualList
          itemCount={balances.length}
          itemHeight={BALANCE_ROW_HEIGHT}
          maxHeight={maxHeight}
          label={`Balances (${balances.length})`}
          className="loom-balance-viewport"
        >
          {({ start, end, offsetBefore, offsetAfter }) => (
            <ul
              className="loom-balance-list loom-balance-list--virtual"
              style={{ paddingTop: offsetBefore, paddingBottom: offsetAfter }}
            >
              {balances.slice(start, end).map((b, i) => (
                <BalanceRow
                  key={balanceKey(b)}
                  balance={b}
                  position={start + i + 1}
                  setSize={balances.length}
                />
              ))}
            </ul>
          )}
        </VirtualList>
      )}
    </div>
  );
}
