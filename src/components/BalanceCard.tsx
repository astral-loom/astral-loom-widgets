import React, { useState, useEffect } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { VirtualList } from '../primitives/VirtualList';
import { truncateKey } from '../utils/format';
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
        {issuer && (
          <span className="loom-balance-issuer" title={issuer}>
            {truncateKey(issuer)}
          </span>
        )}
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
}: BalanceCardProps): React.ReactElement {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;

    if (!publicKey) {
      setBalances([]);
      setError('No Stellar public key provided.');
      setLoading(false);
      return () => {
        isMounted = false;
      };
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setBalances([]);
      setError('Invalid Stellar public key.');
      setLoading(false);
      return () => {
        isMounted = false;
      };
    }

    async function fetchBalances() {
      setLoading(true);
      setError(null);

      try {
        const url = horizonUrl || NETWORK_PRESETS[network].horizonUrl;
        const server = new Horizon.Server(url);
        const account = await server.accounts().accountId(publicKey).call();

        if (isMounted) {
          setBalances(account.balances);
        }
      } catch (err: unknown) {
        if (isMounted) {
          const errorMsg = err instanceof Error ? err.message : 'Failed to fetch balances';
          setError(errorMsg);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    void fetchBalances();

    return () => {
      isMounted = false;
    };
  }, [publicKey, network, horizonUrl]);

  const handleCopy = async () => {
    if (!publicKey || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(publicKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write unavailable or denied
    }
  };

  return (
    <div className={`loom-balance-card astral-balance-card ${className}`.trim()}>
      <div className="loom-balance-header">
        <h3>Account Balance</h3>
        <span className="loom-network-pill">{network}</span>
      </div>

      {publicKey && (
        <div className="loom-balance-key-row">
          <span className="loom-balance-key" title={publicKey}>
            {truncateKey(publicKey)}
          </span>
          <button
            type="button"
            className="loom-copy-btn"
            onClick={handleCopy}
            aria-label="Copy public key"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      )}

      {loading && (
        <p className="loom-balance-status" role="status" aria-busy="true">
          Loading balances...
        </p>
      )}

      {error && (
        <div className="loom-balance-error" role="alert">
          {error}
        </div>
      )}

      {!loading && !error && balances.length === 0 && (
        <p className="loom-balance-status">No balances found.</p>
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
