import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useState, useEffect, useMemo } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { CopyButton, EmptyState, Skeleton, StatusBadge, TruncatedKey } from '../primitives';
import './BalanceCard.css';

export interface BalanceAsset { code: string; issuer?: string }
export interface BalanceCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  className?: string;
  priceProvider?: (assets: BalanceAsset[]) => Promise<Record<string, number>>;
  fiatCurrency?: string;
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
function priceKey(asset: BalanceAsset): string { return `${asset.code}:${asset.issuer ?? ''}`; }

export function BalanceCard({
  publicKey, network = 'testnet', horizonUrl, className = '', priceProvider, fiatCurrency = 'USD',
}: BalanceCardProps): React.ReactElement {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [priceError, setPriceError] = useState<string | null>(null);

  useEffect(() => {
    if (!publicKey) { setBalances([]); setError('No Stellar public key provided.'); setLoading(false); return; }
    if (!StrKey.isValidEd25519PublicKey(publicKey)) { setBalances([]); setError('Invalid Stellar public key.'); setLoading(false); return; }
    const controller = new AbortController();
    const { signal } = controller;
    async function fetchBalances() {
      setLoading(true); setError(null);
      try {
        const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
        cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(() => server.accounts().accountId(publicKey).call(), { signal });
        if (!signal.aborted) setBalances(account.balances);
      } catch (err: unknown) {
        if (!signal.aborted) setError(err instanceof Error ? err.message : 'Failed to fetch balances');
      } finally { if (!signal.aborted) setLoading(false); }
    }
    void fetchBalances();
    return () => controller.abort();
  }, [publicKey, network, horizonUrl]);

  const assets = useMemo(() => balances.filter((b): b is Extract<Balance, {asset_code:string;asset_issuer:string}> => 'asset_code' in b && 'asset_issuer' in b)
    .map(b => ({ code: b.asset_code, issuer: b.asset_issuer })), [balances]);
  useEffect(() => {
    let active = true;
    if (!priceProvider || assets.length === 0) { setPrices({}); setPriceError(null); return; }
    setPriceError(null);
    void priceProvider(assets).then(result => {
      if (!active) return;
      const safe: Record<string, number> = {};
      for (const [key, value] of Object.entries(result)) if (Number.isFinite(value) && value >= 0) safe[key] = value;
      setPrices(safe);
    }).catch(cause => { if (active) { setPrices({}); setPriceError(cause instanceof Error ? cause.message : 'Unable to load asset prices.'); } });
    return () => { active = false; };
  }, [priceProvider, assets]);

  const fiatTotal = balances.reduce((total, balance) => {
    const code = assetLabel(balance);
    const issuer = 'asset_issuer' in balance ? balance.asset_issuer : undefined;
    const price = prices[priceKey({ code, ...(issuer ? { issuer } : {}) })];
    const quantity = Number(balance.balance);
    return price !== undefined && Number.isFinite(quantity) ? total + quantity * price : total;
  }, 0);
  const hasAnyPrice = assets.some(asset => prices[priceKey(asset)] !== undefined);
  const money = (value: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: fiatCurrency }).format(value);

  return (
    <div className={`loom-balance-card astral-balance-card ${className}`.trim()}>
      <div className="loom-balance-header"><h3>Account Balance</h3><StatusBadge variant="accent" className="loom-network-pill">{network}</StatusBadge></div>
      {publicKey && <div className="loom-balance-key-row"><TruncatedKey value={publicKey} className="loom-balance-key" /><CopyButton value={publicKey} className="loom-copy-btn" ariaLabel="Copy public key" /></div>}
      {priceProvider && hasAnyPrice && <div className="loom-balance-fiat-total"><span>Estimated total</span><strong>{money(fiatTotal)}</strong></div>}
      {priceError && <p className="loom-balance-price-error" role="status">Fiat prices unavailable: {priceError}</p>}
      {loading && <Skeleton as="p" label="Loading balances..." className="loom-balance-status" />}
      {error && <EmptyState variant="error" className="loom-balance-error">{error}</EmptyState>}
      {!loading && !error && balances.length === 0 && <EmptyState as="p" className="loom-balance-status">No balances found.</EmptyState>}
      {!loading && !error && balances.length > 0 && <ul className="loom-balance-list">
        {balances.map(balance => {
          const code = assetLabel(balance);
          const issuer = 'asset_issuer' in balance ? balance.asset_issuer : undefined;
          const price = prices[priceKey({ code, ...(issuer ? { issuer } : {}) })];
          return <li key={balanceKey(balance)} className="loom-balance-item">
            <div className="loom-balance-asset"><strong>{code}</strong>{issuer && <TruncatedKey value={issuer} className="loom-balance-issuer" />}</div>
            <div className="loom-balance-values"><span className="loom-balance-amount">{balance.balance}</span>{price !== undefined && <span className="loom-balance-fiat">{money(Number(balance.balance) * price)}</span>}</div>
          </li>;
        })}
      </ul>}
    </div>
  );
}
