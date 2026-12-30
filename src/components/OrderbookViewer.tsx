import React, { useEffect, useMemo, useState } from 'react';
import { Asset, Horizon } from '@stellar/stellar-sdk';
import type { NetworkName } from '../network';
import {
  compareStellarAmounts,
  formatStellarAmount,
  formatStroops,
  parseStellarAmount,
} from '../utils/format';
import { resolveHorizonUrl } from '../utils/stellarNetworks';
import './OrderbookViewer.css';

export interface OrderbookAsset {
  /** Asset code, for example `XLM` or `USDC` */
  code: string;
  /** Issuer public key. Omit for native XLM. */
  issuer?: string | undefined;
}

export interface OrderbookViewerProps {
  /** The asset being sold (the base asset) */
  selling: OrderbookAsset;
  /** The asset being bought (the counter asset) */
  buying: OrderbookAsset;
  /** The network to query (default `testnet`) */
  network?: NetworkName;
  /** Optional custom Horizon URL, overrides the network preset */
  horizonUrl?: string;
  /** Price levels to fetch per side (default 10, max 200) */
  limit?: number;
  /** Re-fetch every this many milliseconds. Omit or 0 to load once. */
  refreshIntervalMs?: number;
  /** Called with the raw price string when a price level is clicked or activated */
  onSelectPrice?: (price: string) => void;
  /** Optional extra CSS class */
  className?: string;
}

interface BookLevel {
  price: string;
  amount: string;
}

interface BookData {
  bids: BookLevel[];
  asks: BookLevel[];
}

interface BookState {
  data: BookData | null;
  error: string | null;
  loading: boolean;
}

interface DepthRow {
  price: string;
  priceLabel: string;
  amountLabel: string;
  totalLabel: string;
  depth: number;
}

interface SpreadInfo {
  mid: number;
  bps: number;
}

type Setup =
  | { ok: true; server: Horizon.Server; selling: Asset; buying: Asset; limit: number }
  | { ok: false };

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 200;
const LOADING_STATE: BookState = { data: null, error: null, loading: true };

function toAsset(asset: OrderbookAsset): Asset {
  const code = asset.code.trim();
  if (!asset.issuer && code.toUpperCase() === 'XLM') return Asset.native();
  return new Asset(code, asset.issuer);
}

function sumStroops(levels: BookLevel[]): bigint {
  return levels.reduce((total, level) => total + (parseStellarAmount(level.amount) ?? 0n), 0n);
}

function buildRows(levels: BookLevel[], maxTotal: bigint): DepthRow[] {
  let running = 0n;
  return levels.map((level) => {
    running += parseStellarAmount(level.amount) ?? 0n;
    const depth = maxTotal > 0n ? Number((running * 10000n) / maxTotal) / 100 : 0;
    return {
      price: level.price,
      priceLabel: formatStellarAmount(level.price, { fallback: level.price }),
      amountLabel: formatStellarAmount(level.amount),
      totalLabel: formatStroops(running),
      depth,
    };
  });
}

function computeSpread(bestBid?: string, bestAsk?: string): SpreadInfo | null {
  if (bestBid === undefined || bestAsk === undefined) return null;
  const bid = Number(bestBid);
  const ask = Number(bestAsk);
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) return null;
  const mid = (bid + ask) / 2;
  return { mid, bps: ((ask - bid) / mid) * 10000 };
}

function trimZeros(value: string): string {
  return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
}

interface OrderSideProps {
  side: 'bid' | 'ask';
  title: string;
  emptyText: string;
  rows: DepthRow[];
  onSelectPrice?: ((price: string) => void) | undefined;
}

function OrderSide({
  side,
  title,
  emptyText,
  rows,
  onSelectPrice,
}: OrderSideProps): React.ReactElement {
  return (
    <div className={`loom-orderbook-side loom-orderbook-side--${side}`}>
      <div className="loom-orderbook-scroll">
        <table className="loom-orderbook-table">
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Price</th>
              <th scope="col">Amount</th>
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="loom-orderbook-none" colSpan={3}>
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.price}
                  className="loom-orderbook-row"
                  data-depth={row.depth}
                  // CSSOM, not a style attribute: the widgets must work under a strict CSP.
                  ref={(el) => el?.style.setProperty('--loom-depth', `${row.depth}%`)}
                >
                  <td className="loom-orderbook-price">
                    {onSelectPrice ? (
                      <button
                        type="button"
                        className="loom-orderbook-price-button"
                        aria-label={`Select ${side} price ${row.priceLabel}`}
                        onClick={() => onSelectPrice(row.price)}
                      >
                        {row.priceLabel}
                      </button>
                    ) : (
                      row.priceLabel
                    )}
                  </td>
                  <td>{row.amountLabel}</td>
                  <td>{row.totalLabel}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Live Stellar DEX orderbook: bid and ask levels with cumulative depth bars, the mid
 * price and the spread in basis points.
 */
export function OrderbookViewer({
  selling,
  buying,
  network = 'testnet',
  horizonUrl,
  limit = DEFAULT_LIMIT,
  refreshIntervalMs,
  onSelectPrice,
  className = '',
}: OrderbookViewerProps): React.ReactElement {
  const sellingCode = selling.code;
  const sellingIssuer = selling.issuer;
  const buyingCode = buying.code;
  const buyingIssuer = buying.issuer;
  const networkName = String(network);
  const refreshMs =
    refreshIntervalMs !== undefined && Number.isFinite(refreshIntervalMs) ? refreshIntervalMs : 0;

  const setup = useMemo<Setup>(() => {
    try {
      return {
        ok: true,
        server: new Horizon.Server(resolveHorizonUrl(networkName, horizonUrl)),
        selling: toAsset({ code: sellingCode, issuer: sellingIssuer }),
        buying: toAsset({ code: buyingCode, issuer: buyingIssuer }),
        limit: Math.min(MAX_LIMIT, Math.max(1, Math.trunc(Number(limit)) || DEFAULT_LIMIT)),
      };
    } catch {
      return { ok: false };
    }
  }, [networkName, horizonUrl, sellingCode, sellingIssuer, buyingCode, buyingIssuer, limit]);

  const [state, setState] = useState<BookState>(LOADING_STATE);

  useEffect(() => {
    if (!setup.ok) return undefined;
    const { server, selling: sellingAsset, buying: buyingAsset, limit: pageSize } = setup;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState(LOADING_STATE);

    const load = async (): Promise<void> => {
      try {
        const response = await server.orderbook(sellingAsset, buyingAsset).limit(pageSize).call();
        if (cancelled) return;
        setState({
          data: {
            bids: response.bids.map((level) => ({ price: level.price, amount: level.amount })),
            asks: response.asks.map((level) => ({ price: level.price, amount: level.amount })),
          },
          error: null,
          loading: false,
        });
      } catch {
        if (cancelled) return;
        setState((previous) => ({
          ...previous,
          error: 'Could not load the orderbook from Horizon.',
          loading: false,
        }));
      }
      if (!cancelled && refreshMs > 0) {
        timer = setTimeout(() => void load(), refreshMs);
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [setup, refreshMs]);

  const view = useMemo(() => {
    if (!state.data) return null;
    const bids = [...state.data.bids].sort((a, b) => compareStellarAmounts(b.price, a.price));
    const asks = [...state.data.asks].sort((a, b) => compareStellarAmounts(a.price, b.price));
    const bidTotal = sumStroops(bids);
    const askTotal = sumStroops(asks);
    const maxTotal = bidTotal > askTotal ? bidTotal : askTotal;
    return {
      bidRows: buildRows(bids, maxTotal),
      askRows: buildRows(asks, maxTotal),
      spread: computeSpread(bids[0]?.price, asks[0]?.price),
    };
  }, [state.data]);

  const rootClass = `loom-orderbook ${className}`.trim();
  const pairLabel = `${sellingCode}/${buyingCode}`;

  if (!setup.ok) {
    return (
      <section className={rootClass} aria-label={`Orderbook ${pairLabel}`}>
        <p className="loom-orderbook-message loom-orderbook-message--error" role="alert">
          One of the assets is invalid. Check the asset codes and issuers.
        </p>
      </section>
    );
  }

  const spread = view?.spread ?? null;
  const isEmpty = view !== null && view.bidRows.length === 0 && view.askRows.length === 0;

  return (
    <section className={rootClass} aria-label={`Orderbook ${pairLabel}`} aria-busy={state.loading}>
      <dl className="loom-orderbook-summary">
        <div>
          <dt>Mid price</dt>
          <dd>{spread ? trimZeros(spread.mid.toFixed(7)) : '-'}</dd>
        </div>
        <div>
          <dt>Spread</dt>
          <dd>{spread ? `${spread.bps.toFixed(2)} bps` : '-'}</dd>
        </div>
      </dl>
      {state.error ? (
        <p className="loom-orderbook-message loom-orderbook-message--error" role="alert">
          {state.error}
          {view ? ' Showing the last data received.' : ''}
        </p>
      ) : null}
      {state.loading && !view ? (
        <p className="loom-orderbook-message" role="status">
          Loading orderbook...
        </p>
      ) : null}
      {isEmpty ? <p className="loom-orderbook-message">No open orders for this pair.</p> : null}
      {view && !isEmpty ? (
        <div className="loom-orderbook-sides">
          <OrderSide
            side="bid"
            title="Bids"
            emptyText="No bids"
            rows={view.bidRows}
            onSelectPrice={onSelectPrice}
          />
          <OrderSide
            side="ask"
            title="Asks"
            emptyText="No asks"
            rows={view.askRows}
            onSelectPrice={onSelectPrice}
          />
        </div>
      ) : null}
    </section>
  );
}
