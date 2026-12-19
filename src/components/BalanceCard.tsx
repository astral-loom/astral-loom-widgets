import React, { useState, useEffect } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { STELLAR_DECIMALS, formatStellarAmount } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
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

function truncateKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export function BalanceCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  horizonServer,
  className = '',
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
        const server =
          horizonServer ?? new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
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
  }, [publicKey, network, horizonUrl, horizonServer]);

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

      {!loading && !error && balances.length > 0 && (
        <ul className="loom-balance-list">
          {balances.map((b) => {
            const code = assetLabel(b);
            const issuer = 'asset_issuer' in b ? b.asset_issuer : undefined;
            return (
              <li key={balanceKey(b)} className="loom-balance-item">
                <div className="loom-balance-asset">
                  <strong>{code}</strong>
                  {issuer && (
                    <span className="loom-balance-issuer" title={issuer}>
                      {truncateKey(issuer)}
                    </span>
                  )}
                </div>
                <span className="loom-balance-amount">
                  {formatStellarAmount(b.balance, {
                    minDecimals: STELLAR_DECIMALS,
                    trimTrailingZeros: false,
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
