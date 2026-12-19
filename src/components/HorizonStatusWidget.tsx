import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NETWORK_PRESETS } from '../network';
import type { NetworkName } from '../network';
import './HorizonStatusWidget.css';

/** Ledger capacity usage (0-1) at or above which the network is considered congested. */
export const CONGESTION_THRESHOLD = 0.85;

export type HorizonStatus = 'checking' | 'operational' | 'congested' | 'degraded' | 'offline';

export interface ServiceProbe {
  /** Whether the service answered successfully. */
  ok: boolean;
  /** Round-trip latency in milliseconds (null if the request failed). */
  latencyMs: number | null;
  /** Error message when the probe failed. */
  error?: string;
}

export interface HorizonStatusSnapshot {
  status: HorizonStatus;
  horizon: ServiceProbe;
  rpc: ServiceProbe;
  /** Ledger capacity usage from Horizon fee stats, 0-1 (null if unavailable). */
  ledgerCapacityUsage: number | null;
  /** Suggested (p90) max fee in stroops, if reported by Horizon. */
  surgeFee: string | null;
  checkedAt: number;
}

export interface HorizonStatusWidgetProps {
  /** Stellar network to monitor; selects default endpoints. */
  network: NetworkName;
  /** Override the Horizon base URL. */
  horizonUrl?: string;
  /** Override the Soroban RPC URL. */
  rpcUrl?: string;
  /** Polling interval in ms (default 30000). Use 0 to disable polling. */
  refreshIntervalMs?: number;
  /** Render a compact badge instead of the diagnostic card. */
  compact?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

const DEFAULT_REFRESH_MS = 30_000;

const STATUS_LABEL: Record<HorizonStatus, string> = {
  checking: 'Checking',
  operational: 'Operational',
  congested: 'Congested',
  degraded: 'Degraded',
  offline: 'Offline',
};

const now = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

const errMessage = (e: unknown): string => (e instanceof Error ? e.message : 'Request failed');

async function timed<T>(
  fn: () => Promise<T>,
): Promise<{ value: T; latencyMs: number } | { error: string }> {
  const start = now();
  try {
    const value = await fn();
    return { value, latencyMs: Math.max(0, Math.round(now() - start)) };
  } catch (e) {
    return { error: errMessage(e) };
  }
}

interface FeeStats {
  ledger_capacity_usage?: string | number;
  max_fee?: { p90?: string };
}

async function probeHorizon(
  baseUrl: string,
  signal: AbortSignal,
): Promise<{ probe: ServiceProbe; stats: FeeStats | null }> {
  const res = await timed(async () => {
    const r = await fetch(`${baseUrl.replace(/\/+$/, '')}/fee_stats`, { signal });
    if (!r.ok) throw new Error(`Horizon responded ${r.status}`);
    return (await r.json()) as FeeStats;
  });
  if ('error' in res)
    return { probe: { ok: false, latencyMs: null, error: res.error }, stats: null };
  return { probe: { ok: true, latencyMs: res.latencyMs }, stats: res.value };
}

async function probeRpc(url: string, signal: AbortSignal): Promise<ServiceProbe> {
  const res = await timed(async () => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }),
      signal,
    });
    if (!r.ok) throw new Error(`Soroban RPC responded ${r.status}`);
    const body = (await r.json()) as { result?: { status?: string }; error?: { message?: string } };
    if (body.error) throw new Error(body.error.message ?? 'Soroban RPC error');
    if (body.result?.status !== 'healthy') throw new Error('Soroban RPC reports unhealthy');
  });
  if ('error' in res) return { ok: false, latencyMs: null, error: res.error };
  return { ok: true, latencyMs: res.latencyMs };
}

/** Pure classifier, exported for reuse and testing. */
export function classifyStatus(
  horizonOk: boolean,
  rpcOk: boolean,
  capacity: number | null,
): Exclude<HorizonStatus, 'checking'> {
  if (!horizonOk && !rpcOk) return 'offline';
  if (!horizonOk || !rpcOk) return 'degraded';
  if (capacity !== null && capacity >= CONGESTION_THRESHOLD) return 'congested';
  return 'operational';
}

const fmtLatency = (p: ServiceProbe): string => (p.latencyMs === null ? '—' : `${p.latencyMs} ms`);

export function HorizonStatusWidget({
  network,
  horizonUrl,
  rpcUrl,
  refreshIntervalMs = DEFAULT_REFRESH_MS,
  compact = false,
  className = '',
}: HorizonStatusWidgetProps): React.ReactElement {
  const preset = NETWORK_PRESETS[network];
  const horizonEndpoint = horizonUrl ?? preset.horizonUrl;
  const rpcEndpoint = rpcUrl ?? preset.rpcUrl;
  const [snapshot, setSnapshot] = useState<HorizonStatusSnapshot | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const check = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const [h, rpc] = await Promise.all([
      probeHorizon(horizonEndpoint, controller.signal),
      probeRpc(rpcEndpoint, controller.signal),
    ]);
    if (controller.signal.aborted) return;
    const raw = h.stats?.ledger_capacity_usage;
    const parsed = raw === undefined ? NaN : Number(raw);
    const capacity = Number.isFinite(parsed) ? parsed : null;
    setSnapshot({
      status: classifyStatus(h.probe.ok, rpc.ok, capacity),
      horizon: h.probe,
      rpc,
      ledgerCapacityUsage: capacity,
      surgeFee: h.stats?.max_fee?.p90 ?? null,
      checkedAt: Date.now(),
    });
  }, [horizonEndpoint, rpcEndpoint]);

  useEffect(() => {
    void check();
    let timer: ReturnType<typeof setInterval> | undefined;
    if (refreshIntervalMs > 0) timer = setInterval(() => void check(), refreshIntervalMs);
    return () => {
      if (timer !== undefined) clearInterval(timer);
      controllerRef.current?.abort();
    };
  }, [check, refreshIntervalMs]);

  const status: HorizonStatus = snapshot?.status ?? 'checking';
  const label = STATUS_LABEL[status];
  const congested = status === 'congested';
  const pct =
    snapshot?.ledgerCapacityUsage != null ? Math.round(snapshot.ledgerCapacityUsage * 100) : null;
  const rootClass = `loom-hs loom-hs-${status} ${className}`.trim();

  if (compact) {
    const summary = `Stellar ${network} network status: ${label}${
      congested ? '. Surge fees likely' : ''
    }`;
    return (
      <span
        className={`${rootClass} loom-hs-compact`}
        role="status"
        aria-live="polite"
        tabIndex={0}
        aria-label={summary}
        title={summary}
        data-status={status}
      >
        <span className="loom-hs-dot" aria-hidden="true" />
        <span className="loom-hs-label">{label}</span>
      </span>
    );
  }

  return (
    <section
      className={`${rootClass} loom-hs-card`}
      aria-label="Network status"
      data-status={status}
    >
      <header className="loom-hs-header">
        <span className="loom-hs-title">Stellar {network}</span>
        <span className="loom-hs-pill" role="status" aria-live="polite">
          <span className="loom-hs-dot" aria-hidden="true" />
          {label}
        </span>
      </header>
      {congested && (
        <p className="loom-hs-warning" role="alert">
          Network congestion: ledger capacity is at {pct}%. Expect surge fees
          {snapshot?.surgeFee ? ` (p90 max fee ${snapshot.surgeFee} stroops)` : ''}.
        </p>
      )}
      <dl className="loom-hs-metrics" tabIndex={0} aria-label="Service diagnostics">
        <div>
          <dt>Horizon</dt>
          <dd>
            {snapshot ? (snapshot.horizon.ok ? fmtLatency(snapshot.horizon) : 'Unreachable') : '…'}
          </dd>
        </div>
        <div>
          <dt>Soroban RPC</dt>
          <dd>{snapshot ? (snapshot.rpc.ok ? fmtLatency(snapshot.rpc) : 'Unreachable') : '…'}</dd>
        </div>
        <div>
          <dt>Ledger capacity</dt>
          <dd>{pct !== null ? `${pct}%` : '—'}</dd>
        </div>
      </dl>
    </section>
  );
}
