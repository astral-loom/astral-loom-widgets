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
import { VirtualList } from '../primitives/VirtualList';
import { ErrorIcon, NetworkIcon } from './StatusIcons';
import './BalanceCard.css';

export interface BalanceCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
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
  if ('asset_code' in balance) return balance.asset_code;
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
      <span className="loom-balance-amount">{balance.balance}</span>
    </li>
  );
});

export function BalanceCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  className = '',
  virtualized = false,
  maxHeight = DEFAULT_LIST_MAX_HEIGHT,
  headingLevel = 3,
}: BalanceCardProps): React.ReactElement {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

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

    const controller = new AbortController();
    const { signal } = controller;
    async function fetchBalances() {
      setLoading(true);
      setError(null);

      try {
        const url = horizonUrl || NETWORK_PRESETS[network].horizonUrl;
        const server = new Horizon.Server(url);
        cancelOnAbort(server.httpClient, signal);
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
  }, [publicKey, network, horizonUrl]);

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
