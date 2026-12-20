import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useEffect, useId, useMemo, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { AssetBadge } from './AssetBadge';
import { EmptyState, Skeleton, StatusBadge } from '../primitives';
import './PortfolioSummaryCard.css';

export interface PortfolioAsset {
  /** Asset code, 'XLM' for the native asset, 'LP Shares' for pool shares. */
  assetCode: string;
  /** Issuer public key for issued assets. */
  issuer?: string;
  /** Balance as reported by Horizon. */
  balance: string;
}

/**
 * Returns a fiat price per asset, keyed by asset code ('XLM', 'USDC')
 * or by 'CODE:ISSUER' when the same code has more than one issuer.
 * The issuer-specific key wins when both are present.
 */
export type PortfolioPriceProvider = (assets: PortfolioAsset[]) => Promise<Record<string, number>>;

export interface PortfolioSummaryCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  priceProvider?: PortfolioPriceProvider;
  /** ISO currency code used for the fiat total. Defaults to 'USD'. */
  currency?: string;
  /** Start with zero-balance assets hidden. The card has a toggle too. */
  hideZeroBalances?: boolean;
  className?: string;
}

type Balance = NonNullable<Horizon.AccountResponse['balances']>[number];

interface PortfolioRow {
  key: string;
  assetCode: string;
  issuer?: string | undefined;
  balance: number;
  balanceText: string;
  /** Fiat value, or null when no price is available for this asset. */
  value: number | null;
  /** Share of the priced total in percent, or null when unpriced. */
  share: number | null;
}

function toAsset(balance: Balance): PortfolioAsset & { key: string } {
  if (balance.asset_type === 'native') {
    return { key: 'native', assetCode: 'XLM', balance: balance.balance };
  }
  if ('asset_code' in balance && 'asset_issuer' in balance) {
    return {
      key: `${balance.asset_code}:${balance.asset_issuer}`,
      assetCode: balance.asset_code,
      issuer: balance.asset_issuer,
      balance: balance.balance,
    };
  }
  if ('liquidity_pool_id' in balance) {
    return {
      key: `lp:${balance.liquidity_pool_id}`,
      assetCode: 'LP Shares',
      balance: balance.balance,
    };
  }
  return {
    key: 'unknown',
    assetCode: 'Unknown',
    balance: (balance as { balance: string }).balance,
  };
}

function priceFor(
  asset: PortfolioAsset & { key: string },
  prices: Record<string, number>,
): number | null {
  const candidates = [asset.key, asset.assetCode];
  for (const candidate of candidates) {
    const price = prices[candidate];
    if (typeof price === 'number' && Number.isFinite(price) && price >= 0) {
      return price;
    }
  }
  return null;
}

function formatCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function formatShare(share: number): string {
  return `${share.toFixed(1)}%`;
}

export function PortfolioSummaryCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  priceProvider,
  currency = 'USD',
  hideZeroBalances = false,
  className = '',
}: PortfolioSummaryCardProps): React.ReactElement {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [prices, setPrices] = useState<Record<string, number> | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [hideZeros, setHideZeros] = useState<boolean>(hideZeroBalances);
  const toggleId = useId();

  useEffect(() => {
    setHideZeros(hideZeroBalances);
  }, [hideZeroBalances]);

  useEffect(() => {
    if (!publicKey) {
      setBalances([]);
      setPrices(null);
      setError('No Stellar public key provided.');
      setLoading(false);
      return;
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setBalances([]);
      setPrices(null);
      setError('Invalid Stellar public key.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    async function fetchPortfolio() {
      setLoading(true);
      setError(null);
      setPriceError(null);

      try {
        const url = horizonUrl || NETWORK_PRESETS[network].horizonUrl;
        const server = new Horizon.Server(url);
        cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(
          () => server.accounts().accountId(publicKey).call(),
          { signal },
        );
        if (signal.aborted) return;
        setBalances(account.balances);
        setLoading(false);

        if (!priceProvider) {
          setPrices(null);
          return;
        }

        try {
          const assets = account.balances.map((balance) => {
            const { assetCode, issuer, balance: amount } = toAsset(balance);
            return issuer ? { assetCode, issuer, balance: amount } : { assetCode, balance: amount };
          });
          const result = await priceProvider(assets);
          if (!signal.aborted) {
            setPrices(result ?? {});
          }
        } catch (err: unknown) {
          if (!signal.aborted) {
            setPrices(null);
            setPriceError(err instanceof Error ? err.message : 'Prices are unavailable right now.');
          }
        }
      } catch (err: unknown) {
        if (!signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to fetch balances');
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchPortfolio();

    return () => {
      controller.abort();
    };
  }, [publicKey, network, horizonUrl, priceProvider]);

  const { rows, total, hasUnpriced } = useMemo(() => {
    const assets = balances.map(toAsset);
    const valued = assets.map((asset) => {
      const amount = Number(asset.balance);
      const balance = Number.isFinite(amount) ? amount : 0;
      const price = prices ? priceFor(asset, prices) : null;
      return {
        key: asset.key,
        assetCode: asset.assetCode,
        issuer: asset.issuer,
        balance,
        balanceText: asset.balance,
        value: price === null ? null : balance * price,
      };
    });
    const pricedTotal = valued.reduce((sum, row) => sum + (row.value ?? 0), 0);
    const withShare: PortfolioRow[] = valued.map((row) => ({
      ...row,
      share: row.value === null ? null : pricedTotal > 0 ? (row.value / pricedTotal) * 100 : 0,
    }));
    withShare.sort((a, b) => {
      if (prices) {
        if (a.value !== null && b.value !== null) return b.value - a.value;
        if (a.value !== null) return -1;
        if (b.value !== null) return 1;
      }
      return b.balance - a.balance;
    });
    return {
      rows: withShare,
      total: pricedTotal,
      hasUnpriced: prices !== null && withShare.some((row) => row.value === null),
    };
  }, [balances, prices]);

  const visibleRows = hideZeros ? rows.filter((row) => row.balance !== 0) : rows;
  const showTotal = !loading && !error && prices !== null;

  return (
    <section className={`loom-portfolio-card ${className}`.trim()} aria-label="Portfolio summary">
      <div className="loom-portfolio-header">
        <h3>Portfolio</h3>
        <StatusBadge variant="accent" className="loom-network-pill">
          {network}
        </StatusBadge>
      </div>

      {showTotal && (
        <p className="loom-portfolio-total">
          <span className="loom-sr-only">Total portfolio value: </span>
          {formatCurrency(total, currency)}
        </p>
      )}

      {priceError && !loading && !error && (
        <p className="loom-portfolio-note" role="status">
          Prices are unavailable, showing balances only. {priceError}
        </p>
      )}

      {hasUnpriced && !loading && !error && (
        <p className="loom-portfolio-note" role="status">
          Some assets have no price and are not counted in the total.
        </p>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="loom-portfolio-toggle">
          <input
            id={toggleId}
            type="checkbox"
            checked={hideZeros}
            onChange={(event) => setHideZeros(event.target.checked)}
          />
          <label htmlFor={toggleId}>Hide zero balances</label>
        </div>
      )}

      {loading && (
        <Skeleton as="p" label="Loading portfolio..." className="loom-portfolio-status" />
      )}

      {error && (
        <EmptyState variant="error" className="loom-portfolio-error">
          {error}
        </EmptyState>
      )}

      {!loading && !error && visibleRows.length === 0 && (
        <EmptyState as="p" className="loom-portfolio-status">
          {rows.length === 0 ? 'No balances found.' : 'All balances are zero.'}
        </EmptyState>
      )}

      {!loading && !error && visibleRows.length > 0 && (
        <ul className="loom-portfolio-list" aria-label="Asset allocation">
          {visibleRows.map((row) => (
            <li key={row.key} className="loom-portfolio-item">
              <div className="loom-portfolio-row">
                <AssetBadge
                  assetCode={row.assetCode}
                  {...(row.issuer ? { issuer: row.issuer } : {})}
                  size="sm"
                />
                <span className="loom-portfolio-amounts">
                  <span className="loom-portfolio-balance">{row.balanceText}</span>
                  {row.value !== null && row.share !== null && (
                    <span className="loom-portfolio-value">
                      {formatCurrency(row.value, currency)} ({formatShare(row.share)})
                    </span>
                  )}
                </span>
              </div>
              {row.share !== null && (
                <>
                  <div className="loom-portfolio-bar" aria-hidden="true">
                    <div
                      className="loom-portfolio-bar-fill"
                      ref={(node) => {
                        if (node)
                          node.style.width = `${Math.min(100, Math.max(0, row.share ?? 0))}%`;
                      }}
                    />
                  </div>
                  <span className="loom-sr-only">
                    {row.assetCode} is {formatShare(row.share)} of the portfolio.
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
