import React, { useEffect, useState } from 'react';
import { AssetBadge } from './AssetBadge';
import './AssetPriceTicker.css';

export interface TickerAsset {
  /** Asset code, e.g. 'XLM' or 'USDC'. Native XLM needs no issuer. */
  code: string;
  /** Issuer public key; omit only for native XLM. */
  issuer?: string;
}

export interface AssetPriceTickerProps {
  baseAsset: TickerAsset;
  counterAsset: TickerAsset;
  /** Stellar network; picks the default Horizon URL. */
  network?: 'public' | 'testnet';
  /** Override the Horizon base URL (takes precedence over `network`). */
  horizonUrl?: string;
  /** Poll interval in ms. Defaults to 60s; 0 disables refreshing. */
  refreshIntervalMs?: number;
  className?: string;
}

interface TradeAggregationRecord {
  timestamp: string;
  open: string;
  close: string;
  base_volume: string;
}

interface TickerState {
  status: 'loading' | 'ready' | 'empty' | 'error';
  price?: number;
  changePercent?: number;
  baseVolume?: number;
}

const HORIZON_URLS: Record<'public' | 'testnet', string> = {
  public: 'https://horizon.stellar.org',
  testnet: 'https://horizon-testnet.stellar.org',
};

function assetParams(prefix: 'base' | 'counter', asset: TickerAsset): Record<string, string> {
  const code = asset.code.trim().toUpperCase();
  if (!asset.issuer && code === 'XLM') {
    return { [`${prefix}_asset_type`]: 'native' };
  }
  return {
    [`${prefix}_asset_type`]: code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12',
    [`${prefix}_asset_code`]: code,
    [`${prefix}_asset_issuer`]: asset.issuer ?? '',
  };
}

export function buildTradeAggregationsUrl(
  horizonUrl: string,
  baseAsset: TickerAsset,
  counterAsset: TickerAsset,
  now: Date,
): string {
  const end = now.getTime();
  const start = end - 24 * 60 * 60 * 1000;
  const params = new URLSearchParams({
    ...assetParams('base', baseAsset),
    ...assetParams('counter', counterAsset),
    start_time: String(start),
    end_time: String(end),
    resolution: String(60 * 60 * 1000),
    offset: '0',
    order: 'asc',
    limit: '200',
  });
  return `${horizonUrl.replace(/\/$/, '')}/trade_aggregations?${params.toString()}`;
}

export function summarizeAggregations(records: TradeAggregationRecord[]): TickerState {
  const usable = records.filter((record) => Number.isFinite(Number(record.close)));
  if (usable.length === 0) {
    return { status: 'empty' };
  }
  const firstOpen = Number(usable[0].open);
  const latestClose = Number(usable[usable.length - 1].close);
  const baseVolume = usable.reduce((sum, record) => sum + (Number(record.base_volume) || 0), 0);
  const changePercent =
    Number.isFinite(firstOpen) && firstOpen !== 0
      ? ((latestClose - firstOpen) / firstOpen) * 100
      : 0;
  return { status: 'ready', price: latestClose, changePercent, baseVolume };
}

function formatPrice(price: number): string {
  if (price >= 100) return price.toFixed(2);
  if (price >= 1) return price.toFixed(4);
  return price.toPrecision(4);
}

/**
 * Live Horizon DEX last-trade price pill with 24h change and base volume,
 * sourced from Horizon's /trade_aggregations endpoint.
 */
export function AssetPriceTicker({
  baseAsset,
  counterAsset,
  network = 'public',
  horizonUrl,
  refreshIntervalMs = 60000,
  className = '',
}: AssetPriceTickerProps): React.ReactElement {
  const [state, setState] = useState<TickerState>({ status: 'loading' });
  const baseCode = baseAsset.code.trim().toUpperCase();
  const counterCode = counterAsset.code.trim().toUpperCase();
  const horizon = horizonUrl ?? HORIZON_URLS[network];

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      try {
        const url = buildTradeAggregationsUrl(horizon, baseAsset, counterAsset, new Date());
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Horizon responded ${response.status}`);
        }
        const body = (await response.json()) as {
          _embedded?: { records?: TradeAggregationRecord[] };
        };
        if (!cancelled) {
          setState(summarizeAggregations(body._embedded?.records ?? []));
        }
      } catch {
        if (!cancelled) {
          setState((previous) => (previous.status === 'ready' ? previous : { status: 'error' }));
        }
      }
    }

    void load();
    if (!refreshIntervalMs || refreshIntervalMs <= 0) {
      return () => {
        cancelled = true;
      };
    }
    const interval = setInterval(() => {
      void load();
    }, refreshIntervalMs);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // Asset identity is captured via codes/issuers below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    horizon,
    refreshIntervalMs,
    baseCode,
    baseAsset.issuer,
    counterCode,
    counterAsset.issuer,
  ]);

  const change = state.changePercent ?? 0;
  const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
  const arrow = direction === 'up' ? '▲' : direction === 'down' ? '▼' : '→';
  const sign = change > 0 ? '+' : change < 0 ? '−' : '';

  return (
    <span className={`loom-price-ticker ${className}`.trim()}>
      <AssetBadge assetCode={baseCode} issuer={baseAsset.issuer} size="sm" />
      <span className="loom-price-ticker-pair">
        {baseCode} / {counterCode}
      </span>
      {state.status === 'loading' ? (
        <span className="loom-price-ticker-muted" role="status">
          Loading price…
        </span>
      ) : state.status === 'empty' ? (
        <span className="loom-price-ticker-muted" role="status">
          No recent trades
        </span>
      ) : state.status === 'error' ? (
        <span className="loom-price-ticker-muted" role="status">
          Price unavailable
        </span>
      ) : (
        <>
          <span className="loom-price-ticker-price">{formatPrice(state.price ?? 0)}</span>
          <span
            className={`loom-price-ticker-change loom-price-ticker-change-${direction}`}
            aria-label={`24 hour change ${sign}${Math.abs(change).toFixed(2)} percent`}
          >
            <span aria-hidden="true">{arrow}</span> {sign}
            {Math.abs(change).toFixed(2)}%
          </span>
          <span className="loom-price-ticker-muted">
            24h vol {(state.baseVolume ?? 0).toLocaleString(undefined, {
              maximumFractionDigits: 2,
            })}{' '}
            {baseCode}
          </span>
        </>
      )}
    </span>
  );
}
