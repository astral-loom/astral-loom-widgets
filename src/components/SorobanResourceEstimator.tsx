import React, { useMemo } from 'react';
import type { rpc } from '@stellar/stellar-sdk';
import { EmptyState, StatusBadge } from '../primitives';
import './SorobanResourceEstimator.css';

export interface SorobanResourceMetrics {
  minResourceFee?: string | number;
  baseFee?: string | number;
  instructions?: number;
  readBytes?: number;
  writeBytes?: number;
  readKeysCount?: number;
  writeKeysCount?: number;
}

export interface SorobanResourceLimits {
  instructions: number;
  readBytes: number;
  writeBytes: number;
  readKeysCount: number;
  writeKeysCount: number;
}

export interface SorobanResourceEstimatorProps {
  simulation?: Partial<rpc.Api.SimulateTransactionSuccessResponse> | null;
  metrics?: SorobanResourceMetrics;
  limits?: Partial<SorobanResourceLimits>;
  title?: string;
  className?: string;
}

export const DEFAULT_SOROBAN_LIMITS: SorobanResourceLimits = {
  instructions: 100_000_000,
  readBytes: 200_000,
  writeBytes: 66_560,
  readKeysCount: 40,
  writeKeysCount: 25,
};

export const HIGH_UTILIZATION_THRESHOLD = 80;

interface ResolvedResources {
  minResourceFee: number;
  baseFee: number;
  instructions: number | undefined;
  readBytes: number | undefined;
  writeBytes: number | undefined;
  readKeysCount: number | undefined;
  writeKeysCount: number | undefined;
}

function toFiniteNonNegative(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return num;
}

function extractFromSimulation(
  simulation?: Partial<rpc.Api.SimulateTransactionSuccessResponse> | null,
): ResolvedResources | null {
  if (!simulation) return null;

  const minResourceFee = toFiniteNonNegative(simulation.minResourceFee) ?? 0;
  let instructions: number | undefined;
  let readBytes: number | undefined;
  let writeBytes: number | undefined;
  let readKeysCount: number | undefined;
  let writeKeysCount: number | undefined;

  // Support legacy/mocked `cost` shape `{ cpuInsns, memBytes }` if present
  const maybeCost = (simulation as { cost?: { cpuInsns?: unknown; memBytes?: unknown } }).cost;
  if (maybeCost) {
    instructions = toFiniteNonNegative(maybeCost.cpuInsns);
    readBytes = toFiniteNonNegative(maybeCost.memBytes);
  }

  // Extract Soroban transactionData resources & footprint when available
  const txData = simulation.transactionData as
    | {
        build?: () => {
          resources?: () => {
            instructions?: () => number;
            diskReadBytes?: () => number;
            readBytes?: () => number;
            writeBytes?: () => number;
            footprint?: () => {
              readOnly?: () => unknown[];
              readWrite?: () => unknown[];
            };
          };
        };
      }
    | undefined;

  if (txData && typeof txData.build === 'function') {
    try {
      const built = txData.build();
      const res = built?.resources?.();
      if (res) {
        const resInsns = toFiniteNonNegative(res.instructions?.());
        if (resInsns !== undefined) instructions = resInsns;

        const resRead =
          toFiniteNonNegative(res.diskReadBytes?.()) ?? toFiniteNonNegative(res.readBytes?.());
        if (resRead !== undefined) readBytes = resRead;

        const resWrite = toFiniteNonNegative(res.writeBytes?.());
        if (resWrite !== undefined) writeBytes = resWrite;

        const footprint = res.footprint?.();
        if (footprint) {
          const ro = footprint.readOnly?.();
          const rw = footprint.readWrite?.();
          if (Array.isArray(ro) || Array.isArray(rw)) {
            const roLen = Array.isArray(ro) ? ro.length : 0;
            const rwLen = Array.isArray(rw) ? rw.length : 0;
            readKeysCount = roLen + rwLen;
            writeKeysCount = rwLen;
          }
        }
      }
    } catch {
      // Fall back cleanly to any already-extracted fields
    }
  }

  return {
    minResourceFee,
    baseFee: 100,
    instructions,
    readBytes,
    writeBytes,
    readKeysCount,
    writeKeysCount,
  };
}

function formatStroopsToXlm(stroops: number): string {
  return (stroops / 10_000_000).toFixed(7);
}

function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${bytes} B`;
}

interface GaugeSpec {
  id: string;
  label: string;
  value: number | undefined;
  max: number;
  formatValue: (n: number) => string;
}

export function SorobanResourceEstimator({
  simulation,
  metrics,
  limits,
  title = 'Soroban Resource Estimate',
  className = '',
}: SorobanResourceEstimatorProps): React.ReactElement {
  const effectiveLimits: SorobanResourceLimits = useMemo(
    () => ({
      instructions: limits?.instructions ?? DEFAULT_SOROBAN_LIMITS.instructions,
      readBytes: limits?.readBytes ?? DEFAULT_SOROBAN_LIMITS.readBytes,
      writeBytes: limits?.writeBytes ?? DEFAULT_SOROBAN_LIMITS.writeBytes,
      readKeysCount: limits?.readKeysCount ?? DEFAULT_SOROBAN_LIMITS.readKeysCount,
      writeKeysCount: limits?.writeKeysCount ?? DEFAULT_SOROBAN_LIMITS.writeKeysCount,
    }),
    [limits],
  );

  const resolved = useMemo<ResolvedResources | null>(() => {
    const fromSim = extractFromSimulation(simulation);
    if (!fromSim && !metrics) return null;

    return {
      minResourceFee: toFiniteNonNegative(metrics?.minResourceFee) ?? fromSim?.minResourceFee ?? 0,
      baseFee: toFiniteNonNegative(metrics?.baseFee) ?? fromSim?.baseFee ?? 100,
      instructions: toFiniteNonNegative(metrics?.instructions) ?? fromSim?.instructions,
      readBytes: toFiniteNonNegative(metrics?.readBytes) ?? fromSim?.readBytes,
      writeBytes: toFiniteNonNegative(metrics?.writeBytes) ?? fromSim?.writeBytes,
      readKeysCount: toFiniteNonNegative(metrics?.readKeysCount) ?? fromSim?.readKeysCount,
      writeKeysCount: toFiniteNonNegative(metrics?.writeKeysCount) ?? fromSim?.writeKeysCount,
    };
  }, [simulation, metrics]);

  if (!resolved) {
    return (
      <div className={`loom-resource-estimator ${className}`.trim()}>
        <div className="loom-resource-header">
          <h3>{title}</h3>
        </div>
        <EmptyState className="loom-resource-empty">
          No simulation data available. Simulate a Soroban transaction to inspect resource usage.
        </EmptyState>
      </div>
    );
  }

  const gauges: GaugeSpec[] = [
    {
      id: 'instructions',
      label: 'CPU Instructions',
      value: resolved.instructions,
      max: effectiveLimits.instructions,
      formatValue: (n) => formatNumber(n),
    },
    {
      id: 'read-bytes',
      label: 'Read Bytes',
      value: resolved.readBytes,
      max: effectiveLimits.readBytes,
      formatValue: formatBytes,
    },
    {
      id: 'write-bytes',
      label: 'Write Bytes',
      value: resolved.writeBytes,
      max: effectiveLimits.writeBytes,
      formatValue: formatBytes,
    },
    {
      id: 'read-keys',
      label: 'Footprint Read Keys',
      value: resolved.readKeysCount,
      max: effectiveLimits.readKeysCount,
      formatValue: (n) => `${n} keys`,
    },
    {
      id: 'write-keys',
      label: 'Footprint Write Keys',
      value: resolved.writeKeysCount,
      max: effectiveLimits.writeKeysCount,
      formatValue: (n) => `${n} keys`,
    },
  ];

  const totalFeeStroops = resolved.minResourceFee + resolved.baseFee;
  const hasHighUtilization = gauges.some(
    (g) =>
      g.value !== undefined && g.max > 0 && (g.value / g.max) * 100 > HIGH_UTILIZATION_THRESHOLD,
  );

  return (
    <div className={`loom-resource-estimator ${className}`.trim()}>
      <div className="loom-resource-header">
        <h3>{title}</h3>
        <StatusBadge variant={hasHighUtilization ? 'danger' : 'success'}>
          {hasHighUtilization ? 'High utilization' : 'Within limits'}
        </StatusBadge>
      </div>

      <div className="loom-resource-gauges">
        {gauges.map((gauge) => {
          const hasValue = gauge.value !== undefined;
          const numericVal = gauge.value ?? 0;
          const rawPercent = gauge.max > 0 ? (numericVal / gauge.max) * 100 : 0;
          const clampedPercent = Math.min(100, Math.max(0, rawPercent));
          const displayPercent = Math.round(rawPercent);
          const isHigh = hasValue && rawPercent > HIGH_UTILIZATION_THRESHOLD;
          const valueText = hasValue
            ? `${gauge.formatValue(numericVal)} / ${gauge.formatValue(gauge.max)} (${displayPercent}%)${isHigh ? ' — High utilization' : ''}`
            : 'Unavailable';

          return (
            <div key={gauge.id} className="loom-resource-row">
              <div className="loom-resource-row-header">
                <span className="loom-resource-label">{gauge.label}</span>
                <span
                  className={`loom-resource-value ${isHigh ? 'loom-resource-value--danger' : ''}`.trim()}
                >
                  {hasValue
                    ? `${gauge.formatValue(numericVal)} / ${gauge.formatValue(gauge.max)} (${displayPercent}%)`
                    : 'N/A'}
                  {isHigh && (
                    <span className="loom-resource-high-tag" aria-hidden="true">
                      {' '}
                      · High
                    </span>
                  )}
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={gauge.label}
                aria-valuemin={0}
                aria-valuenow={hasValue ? numericVal : 0}
                aria-valuemax={gauge.max}
                aria-valuetext={valueText}
                className="loom-resource-track"
              >
                <div
                  className={`loom-resource-fill ${isHigh ? 'loom-resource-fill--danger' : ''}`.trim()}
                  ref={(node) => {
                    if (node) node.style.width = `${hasValue ? clampedPercent : 0}%`;
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="loom-resource-fees">
        <div className="loom-resource-fee-row">
          <span>Min Resource Fee</span>
          <span className="loom-resource-fee-amount">
            {formatNumber(resolved.minResourceFee)} stroops (
            {formatStroopsToXlm(resolved.minResourceFee)} XLM)
          </span>
        </div>
        <div className="loom-resource-fee-row">
          <span>Base Fee</span>
          <span className="loom-resource-fee-amount">
            {formatNumber(resolved.baseFee)} stroops ({formatStroopsToXlm(resolved.baseFee)} XLM)
          </span>
        </div>
        <div className="loom-resource-fee-row loom-resource-fee-row--total">
          <span>Estimated Total Fee</span>
          <span className="loom-resource-fee-amount">
            {formatNumber(totalFeeStroops)} stroops ({formatStroopsToXlm(totalFeeStroops)} XLM)
          </span>
        </div>
      </div>
    </div>
  );
}
