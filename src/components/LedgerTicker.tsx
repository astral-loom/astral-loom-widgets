import React, { useEffect, useRef, useState } from 'react';
import { rpc } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import './LedgerTicker.css';

export type LedgerHealth = 'healthy' | 'degraded' | 'offline';
export interface LedgerTickerProps {
  network?: NetworkName;
  rpcUrl?: string;
  pollIntervalMs?: number;
  showProtocolVersion?: boolean;
  className?: string;
}
interface LedgerSnapshot {
  sequence: number;
  closeTime: number;
  protocolVersion?: number;
}
function closeTimeToMs(value: unknown): number {
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  if (typeof value === 'string') {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric < 1e12 ? numeric * 1000 : numeric;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}
export function LedgerTicker({
  network = 'testnet',
  rpcUrl,
  pollIntervalMs = 6000,
  showProtocolVersion = false,
  className = '',
}: LedgerTickerProps): React.ReactElement {
  const [ledger, setLedger] = useState<LedgerSnapshot | null>(null);
  const [health, setHealth] = useState<LedgerHealth>('degraded');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const closeTimeRef = useRef<number | null>(null);
  useEffect(() => {
    let active = true;
    let failures = 0;
    const server = new rpc.Server(rpcUrl ?? NETWORK_PRESETS[network].rpcUrl);
    const poll = async () => {
      try {
        const [latest, healthResult] = await Promise.all([
          server.getLatestLedger(),
          server.getHealth(),
        ]);
        if (!active) return;
        const closeTime = closeTimeToMs(latest.closeTime);
        closeTimeRef.current = closeTime;
        setLedger({
          sequence: Number(latest.sequence),
          closeTime,
          ...(latest.protocolVersion ? { protocolVersion: Number(latest.protocolVersion) } : {}),
        });
        setElapsed(Math.max(0, Math.floor((Date.now() - closeTime) / 1000)));
        failures = 0;
        setHealth(
          String(healthResult.status ?? '').toLowerCase() === 'healthy' ? 'healthy' : 'degraded',
        );
        setError(null);
      } catch (err: unknown) {
        if (!active) return;
        failures += 1;
        setHealth(failures >= 2 ? 'offline' : 'degraded');
        setError(err instanceof Error ? err.message : 'RPC request failed');
      }
    };
    void poll();
    const pollTimer = setInterval(
      () => {
        void poll();
      },
      Math.max(1000, pollIntervalMs),
    );
    const tickTimer = setInterval(() => {
      if (active && closeTimeRef.current !== null)
        setElapsed(Math.max(0, Math.floor((Date.now() - closeTimeRef.current) / 1000)));
    }, 1000);
    return () => {
      active = false;
      clearInterval(pollTimer);
      clearInterval(tickTimer);
    };
  }, [network, rpcUrl, pollIntervalMs]);
  const label = health === 'healthy' ? 'Healthy' : health === 'degraded' ? 'Degraded' : 'Offline';
  return (
    <div className={`loom-ledger-ticker ${className}`.trim()} role="status" aria-live="polite">
      <span className={`loom-ledger-health loom-ledger-health-${health}`}>
        <span aria-hidden="true">●</span> RPC {label}
      </span>
      <span>
        Ledger <strong>{ledger ? ledger.sequence.toLocaleString() : '—'}</strong>
      </span>
      {ledger && (
        <span>
          Closed <strong>{elapsed}s ago</strong>
        </span>
      )}
      {showProtocolVersion && ledger?.protocolVersion !== undefined && (
        <span>
          Protocol <strong>{ledger.protocolVersion}</strong>
        </span>
      )}
      {error && (
        <span className="loom-ledger-error" title={error}>
          Connection issue
        </span>
      )}
    </div>
  );
}
