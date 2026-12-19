import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useState, useEffect, useCallback } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { CopyButton, EmptyState, StatusBadge, TruncatedKey } from '../primitives';
import './BalanceCard.css';

export interface BalanceCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  className?: string;
  renderLoading?: () => React.ReactNode;
  renderEmpty?: () => React.ReactNode;
  renderError?: (error: string, retry: () => void) => React.ReactNode;
}

type Balance = NonNullable<Horizon.AccountResponse['balances']>[number];

function assetLabel(balance: Balance): string {
  if (balance.asset_type === 'native') return 'XLM';
  if ('asset_code' in balance) return balance.asset_code;
  return 'LP Shares';
}

function balanceKey(balance: Balance): string {
  if (balance.asset_type === 'native') return 'native';
  if ('asset_code' in balance && 'asset_issuer' in balance) return `${balance.asset_code}:${balance.asset_issuer}`;
  if ('liquidity_pool_id' in balance) return `lp:${balance.liquidity_pool_id}`;
  return 'unknown';
}

export function BalanceCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  className = '',
  renderLoading,
  renderEmpty,
  renderError,
}: BalanceCardProps): React.ReactElement {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const retry = useCallback(() => setRetryCount((count) => count + 1), []);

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
        const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
        cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(
          () => server.accounts().accountId(publicKey).call(),
          { signal },
        );
        if (!signal.aborted) setBalances(account.balances);
      } catch (err: unknown) {
        if (!signal.aborted) setError(err instanceof Error ? err.message : 'Failed to fetch balances');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void fetchBalances();
    return () => controller.abort();
  }, [publicKey, network, horizonUrl, retryCount]);

  return (
    <div className={`loom-balance-card astral-balance-card ${className}`.trim()} aria-busy={loading}>
      <div className="loom-balance-header">
        <h3>Account Balance</h3>
        <StatusBadge variant="accent" className="loom-network-pill">{network}</StatusBadge>
      </div>
      {publicKey && (
        <div className="loom-balance-key-row">
          <TruncatedKey value={publicKey} className="loom-balance-key" />
          <CopyButton value={publicKey} className="loom-copy-btn" ariaLabel="Copy public key" />
        </div>
      )}
      {loading && (
        renderLoading ? <div role="status" aria-live="polite">{renderLoading()}</div> : (
          <div className="loom-balance-skeleton" role="status" aria-live="polite" aria-label="Loading account balances">
            <span className="loom-balance-skeleton-row loom-balance-skeleton-heading" />
            {Array.from({ length: 3 }, (_, index) => <span key={index} className="loom-balance-skeleton-row" />)}
          </div>
        )
      )}
      {error && (
        renderError ? <div role="alert">{renderError(error, retry)}</div> : (
          <EmptyState variant="error" className="loom-balance-error" role="alert">
            <span>{error}</span>
            <button type="button" className="loom-balance-retry" onClick={retry}>Retry</button>
          </EmptyState>
        )
      )}
      {!loading && !error && balances.length === 0 && (
        renderEmpty ? <div>{renderEmpty()}</div> : (
          <EmptyState as="p" className="loom-balance-status">No balances found.</EmptyState>
        )
      )}
      {!loading && !error && balances.length > 0 && (
        <ul className="loom-balance-list">
          {balances.map((balance) => {
            const code = assetLabel(balance);
            const issuer = 'asset_issuer' in balance ? balance.asset_issuer : undefined;
            return (
              <li key={balanceKey(balance)} className="loom-balance-item">
                <div className="loom-balance-asset">
                  <strong>{code}</strong>
                  {issuer && <TruncatedKey value={issuer} className="loom-balance-issuer" />}
                </div>
                <span className="loom-balance-amount">{balance.balance}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
