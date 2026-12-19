import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useState, useEffect } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { CopyButton, EmptyState, Skeleton, StatusBadge, TruncatedKey } from '../primitives';
import { useLoomData } from '../data/LoomDataProvider';
import './BalanceCard.css';

export interface BalanceCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  className?: string;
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

export function BalanceCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  className = '',
}: BalanceCardProps): React.ReactElement {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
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
  }, [publicKey, network, horizonUrl, cache, staleTimeMs]);

  return (
    <div className={`loom-balance-card astral-balance-card ${className}`.trim()}>
      <div className="loom-balance-header">
        <h3>Account Balance</h3>
        <StatusBadge variant="accent" className="loom-network-pill">
          {network}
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
          {error}
        </EmptyState>
      )}

      {!loading && !error && balances.length === 0 && (
        <EmptyState as="p" className="loom-balance-status">
          No balances found.
        </EmptyState>
      )}

      {!loading && !error && balances.length > 0 && (
        <ul className="loom-balance-list">
          {balances.map((b) => {
            const code = assetLabel(b);
            const issuer = 'asset_issuer' in b ? b.asset_issuer : undefined;
            return (
              <li key={balanceKey(b)} className="loom-balance-item">
                <div className="loom-balance-asset">
                  <strong>{code}</strong>
                  {issuer && <TruncatedKey value={issuer} className="loom-balance-issuer" />}
                </div>
                <span className="loom-balance-amount">{b.balance}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
