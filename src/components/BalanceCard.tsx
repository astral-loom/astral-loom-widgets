import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useState, useEffect } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { CopyButton, EmptyState, Skeleton, StatusBadge, TruncatedKey } from '../primitives';
import './BalanceCard.css';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';

export interface BalanceCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  className?: string;
}

type Balance = NonNullable<Horizon.AccountResponse['balances']>[number];

function assetLabel(balance: Balance, lpSharesLabel: string): string {
  if (balance.asset_type === 'native') return 'XLM';
  if ('asset_code' in balance) return balance.asset_code;
  return lpSharesLabel;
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
  const { messages, formatNumber } = useLoomLocale();
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!publicKey) {
      setBalances([]);
      setError(messages.noPublicKeyProvided);
      setLoading(false);
      return;
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setBalances([]);
      setError(messages.invalidPublicKey);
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
          const errorMsg = err instanceof Error ? err.message : messages.failedToFetchBalances;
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
  }, [publicKey, network, horizonUrl, messages]);

  return (
    <div className={`loom-balance-card astral-balance-card ${className}`.trim()}>
      <div className="loom-balance-header">
        <h3>{messages.accountBalance}</h3>
        <StatusBadge variant="accent" className="loom-network-pill">
          {network}
        </StatusBadge>
      </div>

      {publicKey && (
        <div className="loom-balance-key-row">
          <TruncatedKey value={publicKey} className="loom-balance-key" />
          <CopyButton
            value={publicKey}
            className="loom-copy-btn"
            ariaLabel={messages.copyPublicKey}
            label={messages.copyLabel}
            copiedLabel={messages.copiedLabel}
            copySuccessStatus={messages.copySuccessStatus}
          />
        </div>
      )}

      {loading && (
        <Skeleton as="p" label={messages.loadingBalances} className="loom-balance-status" />
      )}

      {error && (
        <EmptyState variant="error" className="loom-balance-error">
          {error}
        </EmptyState>
      )}

      {!loading && !error && balances.length === 0 && (
        <EmptyState as="p" className="loom-balance-status">
          {messages.noBalancesFound}
        </EmptyState>
      )}

      {!loading && !error && balances.length > 0 && (
        <ul className="loom-balance-list">
          {balances.map((b) => {
            const code = assetLabel(b, messages.lpShares);
            const issuer = 'asset_issuer' in b ? b.asset_issuer : undefined;
            return (
              <li key={balanceKey(b)} className="loom-balance-item">
                <div className="loom-balance-asset">
                  <strong>{code}</strong>
                  {issuer && <TruncatedKey value={issuer} className="loom-balance-issuer" />}
                </div>
                <span className="loom-balance-amount">
                  {Number.isFinite(Number(b.balance))
                    ? formatNumber(Number(b.balance), {
                        maximumFractionDigits: 7,
                        minimumFractionDigits: Math.min(b.balance.split('.')[1]?.length ?? 0, 7),
                      })
                    : b.balance}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
