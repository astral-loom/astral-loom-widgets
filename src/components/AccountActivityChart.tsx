import React, { useEffect, useId, useMemo, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { EmptyState, Skeleton } from '../primitives';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import './AccountActivityChart.css';

/** One bucket of payment volume. */
export interface AccountActivityPoint {
  label: string;
  incoming: number;
  outgoing: number;
}

/** Ask the chart to aggregate recent Horizon payments for an account. */
export interface AccountActivitySource {
  publicKey: string;
  network: NetworkName;
  /** Only count this asset ('XLM' for native). Counts every asset when omitted. */
  assetCode?: string;
}

export interface AccountActivityChartProps {
  data: AccountActivityPoint[] | AccountActivitySource;
  /** Chart height in pixels (default 120) */
  height?: number;
  /** Show a button that toggles the data table (default true). When false, the table is visually hidden but still available to screen readers. */
  showTableToggle?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

interface RawPayment {
  type: string;
  created_at: string;
  amount?: string;
  from?: string;
  to?: string;
  asset_type?: string;
  asset_code?: string;
}

const VIEW_WIDTH = 320;
const PAD_X = 4;
const PAD_TOP = 4;
const PAD_BOTTOM = 2;
const MAX_BUCKETS = 14;
const FETCH_LIMIT = 200;

function safe(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

const nf = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const fmt = (n: number): string => nf.format(n);

/** Aggregate Horizon payment records into per-day buckets (UTC), oldest first. */
function aggregatePayments(
  records: RawPayment[],
  publicKey: string,
  assetCode?: string,
): AccountActivityPoint[] {
  const days = new Map<string, AccountActivityPoint>();
  for (const r of records) {
    if (
      r.type !== 'payment' &&
      r.type !== 'path_payment_strict_receive' &&
      r.type !== 'path_payment_strict_send'
    ) {
      continue;
    }
    const asset = r.asset_type === 'native' ? 'XLM' : r.asset_code;
    if (assetCode && asset !== assetCode) continue;
    const day = new Date(r.created_at).toISOString().slice(0, 10);
    const amount = safe(parseFloat(r.amount ?? ''));
    const bucket = days.get(day) ?? { label: day, incoming: 0, outgoing: 0 };
    if (r.to === publicKey && r.from !== publicKey) bucket.incoming += amount;
    else if (r.from === publicKey && r.to !== publicKey) bucket.outgoing += amount;
    else continue;
    days.set(day, bucket);
  }
  return [...days.values()].sort((a, b) => a.label.localeCompare(b.label)).slice(-MAX_BUCKETS);
}

function describe(p: AccountActivityPoint): string {
  return `${p.label}: incoming ${fmt(p.incoming)}, outgoing ${fmt(p.outgoing)}`;
}

export function AccountActivityChart({
  data,
  height: heightProp = 120,
  showTableToggle = true,
  className = '',
}: AccountActivityChartProps): React.ReactElement {
  const height = Number.isFinite(heightProp) && heightProp > 0 ? heightProp : 120;
  const uid = useId();
  const tableId = `${uid}-table`;
  const tipId = `${uid}-tip`;
  const isSource = !Array.isArray(data);
  const publicKey = isSource ? data.publicKey : '';
  const network = isSource ? data.network : 'testnet';
  const assetCode = isSource ? data.assetCode : undefined;

  const [fetched, setFetched] = useState<AccountActivityPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const [tableOpen, setTableOpen] = useState(false);

  useEffect(() => {
    if (!isSource) return;
    setFetched([]);
    setError(null);
    if (!publicKey) return;
    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setError('Invalid Stellar public key.');
      return;
    }
    const preset = NETWORK_PRESETS[network];
    if (!preset) {
      setError(`Unknown network: ${String(network)}`);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const run = async () => {
      try {
        setLoading(true);
        const server = new Horizon.Server(preset.horizonUrl);
        cancelOnAbort(server.httpClient, signal);
        const page = (await withExponentialRetry(
          () => server.payments().forAccount(publicKey).order('desc').limit(FETCH_LIMIT).call(),
          { signal },
        )) as unknown as { records: RawPayment[] };
        if (!signal.aborted) setFetched(aggregatePayments(page.records, publicKey, assetCode));
      } catch (err: unknown) {
        if (!signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to fetch account activity');
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };
    void run();
    return () => controller.abort();
  }, [isSource, publicKey, network, assetCode]);

  const points = useMemo(() => {
    const src = Array.isArray(data) ? data : fetched;
    return src.map((p) => ({
      label: String(p.label),
      incoming: safe(p.incoming),
      outgoing: safe(p.outgoing),
    }));
  }, [data, fetched]);

  const max = points.reduce((m, p) => Math.max(m, p.incoming, p.outgoing), 0);
  const innerH = Math.max(1, height - PAD_TOP - PAD_BOTTOM);
  const slot = points.length > 0 ? (VIEW_WIDTH - PAD_X * 2) / points.length : 0;
  const barW = Math.min(slot * 0.4, 24);
  const barH = (v: number): number => (max > 0 ? (v / max) * innerH : 0);
  const baseY = PAD_TOP + innerH;
  const idx = Math.min(focusIdx, Math.max(points.length - 1, 0));
  const activePoint = active !== null ? points[active] : undefined;
  const rootClass = `loom-activity ${className}`.trim();

  if (loading) return <Skeleton label="Loading account activity..." className={rootClass} />;
  if (error) {
    return <EmptyState variant="error" message={error} className={`${rootClass} loom-empty`} />;
  }
  if (points.length === 0) {
    return (
      <EmptyState className={`${rootClass} loom-empty`}>
        {isSource && !publicKey ? 'No public key provided' : 'No activity to display'}
      </EmptyState>
    );
  }

  const totalIn = points.reduce((s, p) => s + p.incoming, 0);
  const totalOut = points.reduce((s, p) => s + p.outgoing, 0);
  const summary = `Payment volume, ${points.length} ${points.length === 1 ? 'period' : 'periods'}: ${fmt(totalIn)} incoming, ${fmt(totalOut)} outgoing.`;

  const move = (to: number) => {
    const next = Math.max(0, Math.min(points.length - 1, to));
    setFocusIdx(next);
    setActive(next);
    const el = document.getElementById(`${uid}-bar-${next}`);
    (el as unknown as HTMLElement | null)?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const keys: Record<string, number> = {
      ArrowRight: i + 1,
      ArrowLeft: i - 1,
      Home: 0,
      End: points.length - 1,
    };
    const target = keys[e.key];
    if (target !== undefined) {
      e.preventDefault();
      move(target);
    } else if (e.key === 'Escape') {
      setActive(null);
    }
  };

  const tableHidden = showTableToggle && !tableOpen;

  return (
    <div className={rootClass}>
      <p className="loom-activity-summary">{summary}</p>
      <div
        className="loom-activity-plot"
        ref={(node) => {
          if (node) node.style.height = `${height}px`;
        }}
      >
        <svg
          className="loom-activity-svg"
          viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
          preserveAspectRatio="none"
          role="group"
          aria-label="Payment volume chart"
        >
          <line
            className="loom-activity-baseline"
            x1={PAD_X}
            x2={VIEW_WIDTH - PAD_X}
            y1={baseY}
            y2={baseY}
          />
          {points.map((p, i) => {
            const x0 = PAD_X + i * slot;
            const cx = x0 + slot / 2;
            const hIn = barH(p.incoming);
            const hOut = barH(p.outgoing);
            return (
              <g
                key={i}
                id={`${uid}-bar-${i}`}
                className={`loom-activity-point${active === i ? ' is-active' : ''}`}
                tabIndex={i === idx ? 0 : -1}
                role="img"
                aria-label={describe(p)}
                aria-describedby={active === i ? tipId : undefined}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => {
                  setFocusIdx(i);
                  setActive(i);
                }}
                onBlur={() => setActive(null)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                <rect
                  className="loom-activity-hit"
                  x={x0}
                  y={PAD_TOP}
                  width={slot}
                  height={innerH}
                />
                <rect
                  className="loom-activity-bar loom-activity-bar--in"
                  x={cx - barW}
                  y={baseY - hIn}
                  width={barW}
                  height={hIn}
                />
                <rect
                  className="loom-activity-bar loom-activity-bar--out"
                  x={cx}
                  y={baseY - hOut}
                  width={barW}
                  height={hOut}
                />
              </g>
            );
          })}
        </svg>
        {activePoint && (
          <div
            id={tipId}
            role="tooltip"
            className="loom-activity-tooltip"
            ref={(node) => {
              if (node) node.style.left = `${(((active as number) + 0.5) / points.length) * 100}%`;
            }}
          >
            <strong>{activePoint.label}</strong>
            <span className="loom-activity-tip-in">In: {fmt(activePoint.incoming)}</span>
            <span className="loom-activity-tip-out">Out: {fmt(activePoint.outgoing)}</span>
          </div>
        )}
      </div>
      {max === 0 && <p className="loom-activity-note">No payment volume in this period.</p>}
      <div className="loom-activity-legend" aria-hidden="true">
        <span className="loom-activity-key loom-activity-key--in">Incoming</span>
        <span className="loom-activity-key loom-activity-key--out">Outgoing</span>
      </div>
      {showTableToggle && (
        <button
          type="button"
          className="loom-activity-toggle"
          aria-expanded={tableOpen}
          aria-controls={tableId}
          onClick={() => setTableOpen((o) => !o)}
        >
          {tableOpen ? 'Hide data table' : 'Show data table'}
        </button>
      )}
      <div
        id={tableId}
        className={showTableToggle ? 'loom-activity-table-wrap' : 'loom-activity-sr-only'}
        hidden={tableHidden}
      >
        <table className="loom-activity-table">
          <caption className="loom-activity-sr-only">Payment volume by period</caption>
          <thead>
            <tr>
              <th scope="col">Period</th>
              <th scope="col">Incoming</th>
              <th scope="col">Outgoing</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={i}>
                <th scope="row">{p.label}</th>
                <td>{fmt(p.incoming)}</td>
                <td>{fmt(p.outgoing)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
