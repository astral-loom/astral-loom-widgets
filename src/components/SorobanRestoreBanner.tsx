import React, { useEffect, useRef, useState } from 'react';
import './SorobanRestoreBanner.css';

const STROOPS_PER_XLM = 10_000_000n;
const INTEGER_PATTERN = /^-?\d+$/;

/**
 * Converts a stroop amount string into a fixed-point XLM string (7 decimal places)
 * using BigInt arithmetic so arbitrarily large values never lose precision.
 */
export function formatStroopsToXlm(stroops: string): string {
  const trimmed = stroops.trim();
  if (!INTEGER_PATTERN.test(trimmed)) {
    return '0.0000000';
  }

  const value = BigInt(trimmed);
  const isNegative = value < 0n;
  const abs = isNegative ? -value : value;
  const whole = abs / STROOPS_PER_XLM;
  const fraction = (abs % STROOPS_PER_XLM).toString().padStart(7, '0');
  return `${isNegative ? '-' : ''}${whole.toString()}.${fraction}`;
}

export interface SorobanRestoreBannerProps {
  /** Minimum resource fee in stroops required to restore archived entries. */
  minResourceFee: string;
  /** Optional count of archived ledger keys that need restoration. */
  archivedKeysCount?: number;
  /** Callback invoked when the user clicks the Restore button. */
  onRestore?: () => Promise<void>;
  /** Controlled loading state for the Restore button. */
  restoring?: boolean;
  /** External error message to display if restoration failed. */
  error?: string | null;
  /** Optional extra CSS class. */
  className?: string;
}

/**
 * Actionable state-restoration banner for Soroban simulations that return
 * `rpc.Api.isSimulationRestore()`. Explains why contract state is archived,
 * displays the exact stroops + XLM restore fee using BigInt fixed-point math,
 * and exposes an accessible one-click Restore trigger.
 */
export function SorobanRestoreBanner({
  minResourceFee,
  archivedKeysCount,
  onRestore,
  restoring = false,
  error = null,
  className = '',
}: SorobanRestoreBannerProps): React.ReactElement {
  const [internalRestoring, setInternalRestoring] = useState(false);
  const [internalError, setInternalError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isRestoring = restoring || internalRestoring;
  const activeError = error ?? internalError;
  const xlmAmount = formatStroopsToXlm(minResourceFee);
  const normalizedStroops = INTEGER_PATTERN.test(minResourceFee.trim())
    ? BigInt(minResourceFee.trim()).toString()
    : '0';

  const handleRestoreClick = async () => {
    if (!onRestore || isRestoring) return;
    setInternalError(null);
    setInternalRestoring(true);
    try {
      await onRestore();
    } catch (err: unknown) {
      if (mountedRef.current) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Failed to restore archived Soroban state.';
        setInternalError(message);
      }
    } finally {
      if (mountedRef.current) {
        setInternalRestoring(false);
      }
    }
  };

  const entryLabel =
    archivedKeysCount !== undefined && archivedKeysCount >= 0
      ? archivedKeysCount === 1
        ? '1 archived ledger entry'
        : `${archivedKeysCount} archived ledger entries`
      : null;

  return (
    <div
      role="alert"
      className={`loom-restore-banner ${className}`.trim()}
      data-restoring={isRestoring ? 'true' : 'false'}
    >
      <div className="loom-restore-banner-header">
        <svg
          className="loom-restore-banner-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <div className="loom-restore-banner-heading">
          <strong className="loom-restore-banner-title">Archived Soroban State Detected</strong>
          {entryLabel && <span className="loom-restore-banner-count">{entryLabel}</span>}
        </div>
      </div>

      <p className="loom-restore-banner-description">
        One or more persistent contract entries required by this transaction have expired and been
        archived on-chain. Restore the archived state before submitting your transaction.
      </p>

      <div className="loom-restore-banner-fee" aria-label="Estimated restore fee">
        <span className="loom-restore-banner-fee-label">Restore fee</span>
        <span className="loom-restore-banner-fee-value">
          <span className="loom-restore-banner-xlm">{xlmAmount} XLM</span>
          <span className="loom-restore-banner-stroops">({normalizedStroops} stroops)</span>
        </span>
      </div>

      {activeError && (
        <div className="loom-restore-banner-error" role="status" aria-live="assertive">
          {activeError}
        </div>
      )}

      {onRestore && (
        <div className="loom-restore-banner-actions">
          <button
            type="button"
            className="loom-restore-banner-btn"
            onClick={() => void handleRestoreClick()}
            disabled={isRestoring}
            aria-busy={isRestoring}
          >
            {isRestoring ? 'Restoring state…' : 'Restore Archived State'}
          </button>
        </div>
      )}
    </div>
  );
}
