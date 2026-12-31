import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { CopyButton, EmptyState, Skeleton, StatusBadge, TruncatedKey } from '../primitives';
import { VirtualList } from '../primitives/VirtualList';
import { Heading } from '../primitives/Heading';
import { useLoomData } from '../data/LoomDataProvider';
import { NetworkIcon } from './StatusIcons';
import { OfflineNotice } from './OfflineNotice';
import { useOnlineStatus, useReconnectRetry } from '../hooks/useOnlineStatus';
import { STELLAR_DECIMALS, formatStellarAmount } from '../utils/format';
import './BalanceCard.css';

export interface BalanceAsset {
  code: string;
  issuer?: string | undefined;
}
export type BalanceSort = 'balance-desc' | 'code-asc';
export interface BalanceCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  horizonServer?: Horizon.Server;
  className?: string;
  searchable?: boolean;
  sortable?: boolean;
  hideZeroBalances?: boolean;
  showTrustlineLimits?: boolean;
  priceProvider?: (assets: BalanceAsset[]) => Promise<Record<string, number>>;
  fiatCurrency?: string;
  headingLevel?: number;
  virtualized?: boolean;
  maxHeight?: number;
  /** Refetch automatically when the browser comes back online after a failed request. */
  retryOnReconnect?: boolean;
}
type Balance = NonNullable<Horizon.AccountResponse['balances']>[number];
type ExtendedBalance = Balance & {
  limit?: string;
  buying_liabilities?: string;
  selling_liabilities?: string;
  liquidity_pool_id?: string;
};
function assetLabel(balance: Balance): string {
  if (balance.asset_type === 'native') return 'XLM';
  if ('asset_code' in balance) return balance.asset_code;
  return 'LP Shares';
}
function balanceKey(balance: Balance): string {
  if (balance.asset_type === 'native') return 'native';
  if ('asset_code' in balance && 'asset_issuer' in balance)
    return `${balance.asset_code}:${balance.asset_issuer}`;
  if ('liquidity_pool_id' in balance) return `lp:${balance.liquidity_pool_id}`;
  return 'unknown';
}
function decimalUnits(value: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(value);
  if (!match) return 0n;
  const fraction = (match[3] ?? '').slice(0, 7).padEnd(7, '0');
  const units = BigInt(match[2] ?? '0') * 10_000_000n + BigInt(fraction || '0');
  return match[1] === '-' ? -units : units;
}
function isZero(value: string): boolean {
  return /^-?0(?:\.0*)?$/.test(value.trim());
}
function priceKey(asset: BalanceAsset): string {
  return `${asset.code}:${asset.issuer ?? ''}`;
}

interface BalanceListProps {
  balances: Balance[];
  prices: Record<string, number>;
  showLimits: boolean;
  money: (value: number) => string;
  virtualized: boolean;
  maxHeight: number;
}

const BalanceList = React.memo(function BalanceList({
  balances,
  prices,
  showLimits,
  money,
  virtualized,
  maxHeight,
}: BalanceListProps): React.ReactElement | null {
  if (balances.length === 0) return null;

  if (virtualized) {
    return (
      <VirtualList
        itemCount={balances.length}
        itemHeight={56}
        maxHeight={maxHeight}
        label={`Balances (${balances.length})`}
      >
        {({ start, end, offsetBefore, offsetAfter }) => (
          <ul
            className="loom-balance-list"
            ref={(el) => {
              if (el) {
                el.style.paddingTop = `${offsetBefore}px`;
                el.style.paddingBottom = `${offsetAfter}px`;
              }
            }}
          >
            {balances.slice(start, end).map((balance, i) => {
              const index = start + i;
              const code = assetLabel(balance);
              const issuer = 'asset_issuer' in balance ? balance.asset_issuer : undefined;
              const extended = balance as ExtendedBalance;
              const price = prices[priceKey({ code, issuer })];
              return (
                <li
                  key={balanceKey(balance)}
                  className="loom-balance-item"
                  ref={(el) => {
                    if (el) el.style.height = '56px';
                  }}
                  aria-posinset={index + 1}
                  aria-setsize={balances.length}
                >
                  <div className="loom-balance-asset">
                    <strong>{code}</strong>
                    {issuer && <TruncatedKey value={issuer} className="loom-balance-issuer" />}
                    {extended.liquidity_pool_id && (
                      <span className="loom-balance-issuer">
                        Pool: {extended.liquidity_pool_id}
                      </span>
                    )}
                    {showLimits && balance.asset_type !== 'native' && (
                      <div className="loom-balance-details">
                        {extended.limit !== undefined && <span>Limit: {extended.limit}</span>}
                        {extended.buying_liabilities !== undefined && (
                          <span>Buying liabilities: {extended.buying_liabilities}</span>
                        )}
                        {extended.selling_liabilities !== undefined && (
                          <span>Selling liabilities: {extended.selling_liabilities}</span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="loom-balance-values">
                    <span className="loom-balance-amount">
                      {formatStellarAmount(balance.balance, {
                        minDecimals: STELLAR_DECIMALS,
                        trimTrailingZeros: false,
                        fallback: balance.balance,
                      })}
                    </span>
                    {price !== undefined && (
                      <span className="loom-balance-fiat">
                        {money(Number(balance.balance) * price)}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </VirtualList>
    );
  }

  return (
    <ul className="loom-balance-list">
      {balances.map((balance) => {
        const code = assetLabel(balance);
        const issuer = 'asset_issuer' in balance ? balance.asset_issuer : undefined;
        const extended = balance as ExtendedBalance;
        const price = prices[priceKey({ code, issuer })];
        return (
          <li key={balanceKey(balance)} className="loom-balance-item">
            <div className="loom-balance-asset">
              <strong>{code}</strong>
              {issuer && <TruncatedKey value={issuer} className="loom-balance-issuer" />}
              {extended.liquidity_pool_id && (
                <span className="loom-balance-issuer">Pool: {extended.liquidity_pool_id}</span>
              )}
              {showLimits && balance.asset_type !== 'native' && (
                <div className="loom-balance-details">
                  {extended.limit !== undefined && <span>Limit: {extended.limit}</span>}
                  {extended.buying_liabilities !== undefined && (
                    <span>Buying liabilities: {extended.buying_liabilities}</span>
                  )}
                  {extended.selling_liabilities !== undefined && (
                    <span>Selling liabilities: {extended.selling_liabilities}</span>
                  )}
                </div>
              )}
            </div>
            <div className="loom-balance-values">
              <span className="loom-balance-amount">
                {formatStellarAmount(balance.balance, {
                  minDecimals: STELLAR_DECIMALS,
                  trimTrailingZeros: false,
                  fallback: balance.balance,
                })}
              </span>
              {price !== undefined && (
                <span className="loom-balance-fiat">{money(Number(balance.balance) * price)}</span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
});

export function BalanceCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  horizonServer,
  className = '',
  searchable = false,
  sortable = false,
  hideZeroBalances = false,
  showTrustlineLimits = false,
  priceProvider,
  fiatCurrency = 'USD',
  headingLevel = 3,
  virtualized = false,
  maxHeight = 320,
  retryOnReconnect = false,
}: BalanceCardProps): React.ReactElement {
  const loomData = useLoomData();
  const cache = loomData?.cache;
  const staleTimeMs = loomData?.staleTimeMs;
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState<boolean>(StrKey.isValidEd25519PublicKey(publicKey));
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<BalanceSort>('balance-desc');
  const [hideZero, setHideZero] = useState(hideZeroBalances);
  const [showLimits, setShowLimits] = useState(showTrustlineLimits);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [priceError, setPriceError] = useState<string | null>(null);
  const online = useOnlineStatus();
  const reloadKey = useReconnectRetry(retryOnReconnect, error !== null);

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

    // Shared cache path: sibling widgets with the same key reuse one request.
    if (cache && !horizonServer) {
      let applied: unknown;
      const unsubscribe = cache.subscribe<{ balances: Balance[] }>(
        { resource: `balances@${horizonUrl ?? ''}`, publicKey, network },
        async () => {
          const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
          return (await withExponentialRetry(() =>
            server.accounts().accountId(publicKey).call(),
          )) as { balances: Balance[] };
        },
        (snap) => {
          if (snap.data) {
            if (snap.data !== applied) {
              applied = snap.data;
              setBalances(snap.data.balances);
            }
            setError(null);
          } else {
            applied = undefined;
            setBalances([]);
            setError(snap.error ? snap.error.message : null);
          }
          setLoading(snap.isLoading);
        },
        { staleTimeMs },
      );
      return () => {
        unsubscribe();
      };
    }

    const controller = new AbortController();
    const { signal } = controller;
    async function fetchBalances() {
      setLoading(true);
      setError(null);
      try {
        const server =
          horizonServer ?? new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
        if (!horizonServer) cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(
          () => server.accounts().accountId(publicKey).call(),
          { signal },
        );
        if (!signal.aborted) setBalances(account.balances);
      } catch (err: unknown) {
        if (!signal.aborted)
          setError(err instanceof Error ? err.message : 'Failed to fetch balances');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void fetchBalances();
    return () => controller.abort();
  }, [publicKey, network, horizonUrl, horizonServer, cache, staleTimeMs, reloadKey]);

  const assets = useMemo(
    () =>
      balances
        .filter(
          (b): b is Extract<Balance, { asset_code: string; asset_issuer: string }> =>
            'asset_code' in b && 'asset_issuer' in b,
        )
        .map((b) => ({ code: b.asset_code, issuer: b.asset_issuer })),
    [balances],
  );
  useEffect(() => {
    let active = true;
    if (!priceProvider) {
      // No pricing configured; nothing to update.
      return;
    }
    if (assets.length === 0) {
      // No assets to price; reset any stale prices.
      setPrices((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setPriceError((prev) => (prev === null ? prev : null));
      return;
    }
    setPriceError(null);
    void priceProvider(assets)
      .then((result) => {
        if (!active) return;
        const safe: Record<string, number> = {};
        for (const [key, value] of Object.entries(result))
          if (Number.isFinite(value) && value >= 0) safe[key] = value;
        setPrices(safe);
      })
      .catch((cause) => {
        if (active) {
          setPrices({});
          setPriceError(cause instanceof Error ? cause.message : 'Unable to load asset prices.');
        }
      });
    return () => {
      active = false;
    };
  }, [priceProvider, assets]);

  const visibleBalances = useMemo(() => {
    let result = balances.filter((balance) => {
      const code = assetLabel(balance);
      const issuer = 'asset_issuer' in balance ? balance.asset_issuer : '';
      const matches =
        `${code} ${issuer} ${'liquidity_pool_id' in balance ? balance.liquidity_pool_id : ''}`
          .toLowerCase()
          .includes(search.trim().toLowerCase());
      return matches && !(hideZero && balance.asset_type !== 'native' && isZero(balance.balance));
    });
    if (sortable)
      result = [...result].sort((a, b) =>
        sort === 'code-asc'
          ? assetLabel(a).localeCompare(assetLabel(b)) || balanceKey(a).localeCompare(balanceKey(b))
          : decimalUnits(b.balance) > decimalUnits(a.balance)
            ? 1
            : decimalUnits(b.balance) < decimalUnits(a.balance)
              ? -1
              : assetLabel(a).localeCompare(assetLabel(b)),
      );
    return result;
  }, [balances, search, hideZero, sortable, sort]);

  const fiatTotal = balances.reduce((total, balance) => {
    const code = assetLabel(balance);
    const issuer = 'asset_issuer' in balance ? balance.asset_issuer : undefined;
    const price = prices[priceKey({ code, issuer })];
    const quantity = Number(balance.balance);
    return price !== undefined && Number.isFinite(quantity) ? total + quantity * price : total;
  }, 0);
  const hasAnyPrice = assets.some((asset) => prices[priceKey(asset)] !== undefined);
  const money = useCallback(
    (value: number) =>
      new Intl.NumberFormat(undefined, { style: 'currency', currency: fiatCurrency }).format(value),
    [fiatCurrency],
  );

  return (
    <div className={`loom-balance-card astral-balance-card ${className}`.trim()}>
      <div className="loom-balance-header">
        <Heading level={Math.min(6, Math.max(1, headingLevel)) as 1 | 2 | 3 | 4 | 5 | 6}>
          Account Balance
        </Heading>
        <StatusBadge variant="accent" className="loom-network-pill">
          <NetworkIcon />
          {network}
        </StatusBadge>
      </div>
      {!online && <OfflineNotice />}
      {publicKey && !loading && (
        <div className="loom-balance-key-row">
          <TruncatedKey value={publicKey} className="loom-balance-key" />
          <CopyButton
            value={publicKey}
            className="loom-copy-btn"
            ariaLabel="Copy public key"
            copySuccessStatus="Public key copied to clipboard"
          />
        </div>
      )}
      {priceProvider && hasAnyPrice && (
        <div className="loom-balance-fiat-total">
          <span>Estimated total</span>
          <strong>{money(fiatTotal)}</strong>
        </div>
      )}
      {priceError && (
        <p className="loom-balance-price-error" role="status">
          Fiat prices unavailable: {priceError}
        </p>
      )}
      {(searchable || sortable || hideZeroBalances || showTrustlineLimits) && (
        <div className="loom-balance-controls">
          {searchable && (
            <label>
              Search assets
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Asset or issuer"
              />
            </label>
          )}
          {sortable && (
            <label>
              Sort by
              <select value={sort} onChange={(e) => setSort(e.target.value as BalanceSort)}>
                <option value="balance-desc">Balance (high to low)</option>
                <option value="code-asc">Asset code (A–Z)</option>
              </select>
            </label>
          )}
          {hideZeroBalances && (
            <label className="loom-balance-toggle">
              <input
                type="checkbox"
                checked={hideZero}
                onChange={(e) => setHideZero(e.target.checked)}
              />{' '}
              Hide zero balances
            </label>
          )}
          {showTrustlineLimits && (
            <label className="loom-balance-toggle">
              <input
                type="checkbox"
                checked={showLimits}
                onChange={(e) => setShowLimits(e.target.checked)}
              />{' '}
              Show trustline limits
            </label>
          )}
        </div>
      )}
      {loading && <Skeleton as="p" label="Loading balances..." className="loom-balance-status" />}
      {error && (
        <EmptyState variant="error" className="loom-balance-error">
          {error}
        </EmptyState>
      )}
      {!loading && !error && visibleBalances.length === 0 && (
        <EmptyState as="p" className="loom-balance-status">
          {balances.length ? 'No assets match your filters.' : 'No balances found.'}
        </EmptyState>
      )}
      {!loading && !error && visibleBalances.length > 0 && (
        <BalanceList
          balances={visibleBalances}
          prices={prices}
          showLimits={showLimits}
          money={money}
          virtualized={virtualized}
          maxHeight={maxHeight}
        />
      )}
    </div>
  );
}
