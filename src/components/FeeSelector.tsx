import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Horizon } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { Skeleton, StatusBadge } from '../primitives';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import './FeeSelector.css';

export type FeeTier = 'economy' | 'standard' | 'priority' | 'custom';

export interface FeeStatsData {
  last_ledger_base_fee?: string | number;
  ledger_capacity_usage?: string | number;
  fee_charged?: {
    min?: string | number;
    mode?: string | number;
    p50?: string | number;
    p70?: string | number;
    p95?: string | number;
    max?: string | number;
  };
}

export interface FeeSelectorProps {
  network?: NetworkName;
  horizonUrl?: string;
  feeStats?: FeeStatsData;
  value?: string;
  defaultTier?: Exclude<FeeTier, 'custom'>;
  onChange: (feeInStroops: string, tier: FeeTier) => void;
  className?: string;
}

export const MIN_FEE_STROOPS = 100;

const FALLBACK_FEES: Record<Exclude<FeeTier, 'custom'>, string> = {
  economy: '100',
  standard: '1000',
  priority: '5000',
};

const TIER_ORDER: FeeTier[] = ['economy', 'standard', 'priority', 'custom'];

const TIER_META: Record<Exclude<FeeTier, 'custom'>, { label: string; percentile: string }> = {
  economy: { label: 'Economy', percentile: 'p50' },
  standard: { label: 'Standard', percentile: 'p70' },
  priority: { label: 'Priority', percentile: 'p95' },
};

function parseStroopValue(raw: string | number | undefined, fallback: number): string {
  if (raw === undefined || raw === null || raw === '') {
    return String(fallback);
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < MIN_FEE_STROOPS) {
    return String(Math.max(MIN_FEE_STROOPS, fallback));
  }
  return String(Math.ceil(parsed));
}

export function stroopsToXlm(stroops: string | number): string {
  const num = Number(stroops);
  if (!Number.isFinite(num) || num < 0) return '0.0000000';
  return (num / 10_000_000).toFixed(7);
}

function deriveTierFees(stats: FeeStatsData | null): Record<Exclude<FeeTier, 'custom'>, string> {
  if (!stats) {
    return { ...FALLBACK_FEES };
  }
  const baseFee = Number(stats.last_ledger_base_fee ?? MIN_FEE_STROOPS);
  const safeBase =
    Number.isFinite(baseFee) && baseFee >= MIN_FEE_STROOPS ? baseFee : MIN_FEE_STROOPS;
  const economy = parseStroopValue(stats.fee_charged?.p50, safeBase);
  const standard = parseStroopValue(
    stats.fee_charged?.p70,
    Math.max(Number(economy), Number(FALLBACK_FEES.standard)),
  );
  const priority = parseStroopValue(
    stats.fee_charged?.p95,
    Math.max(Number(standard), Number(FALLBACK_FEES.priority)),
  );
  return { economy, standard, priority };
}

function getCongestionPercent(stats: FeeStatsData | null): number | null {
  if (!stats || stats.ledger_capacity_usage === undefined || stats.ledger_capacity_usage === null) {
    return null;
  }
  const usage = Number(stats.ledger_capacity_usage);
  if (!Number.isFinite(usage) || usage < 0) return null;
  return Math.min(100, Math.round(usage * 100));
}

export function FeeSelector({
  network = 'testnet',
  horizonUrl,
  feeStats: injectedFeeStats,
  value,
  defaultTier = 'standard',
  onChange,
  className = '',
}: FeeSelectorProps): React.ReactElement {
  const [fetchedStats, setFetchedStats] = useState<FeeStatsData | null>(null);
  const [loading, setLoading] = useState<boolean>(!injectedFeeStats);
  const [warning, setWarning] = useState<string | null>(null);
  const [selectedTier, setSelectedTier] = useState<FeeTier>(defaultTier);
  const [customStroops, setCustomStroops] = useState<string>(value ?? FALLBACK_FEES[defaultTier]);

  const groupLabelId = useId();
  const customInputId = useId();
  const customErrorId = useId();
  const radioRefs = useRef<Record<FeeTier, HTMLButtonElement | null>>({
    economy: null,
    standard: null,
    priority: null,
    custom: null,
  });

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (injectedFeeStats) {
      setLoading(false);
      setWarning(null);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function loadFeeStats() {
      setLoading(true);
      setWarning(null);
      try {
        const url = horizonUrl || NETWORK_PRESETS[network].horizonUrl;
        const server = new Horizon.Server(url);
        cancelOnAbort(server.httpClient, signal);
        const stats = await withExponentialRetry(() => server.feeStats(), { signal });
        if (!signal.aborted) {
          setFetchedStats(stats);
        }
      } catch (err: unknown) {
        if (!signal.aborted) {
          const msg = err instanceof Error ? err.message : 'Unable to fetch Horizon fee stats';
          setFetchedStats(null);
          setWarning(`Live fee stats unavailable (${msg}). Using safe default tiers.`);
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadFeeStats();

    return () => {
      controller.abort();
    };
  }, [injectedFeeStats, network, horizonUrl]);

  const activeStats = injectedFeeStats ?? fetchedStats;
  const tierFees = useMemo(() => deriveTierFees(activeStats), [activeStats]);
  const congestionPercent = useMemo(() => getCongestionPercent(activeStats), [activeStats]);

  const customError = useMemo(() => {
    if (selectedTier !== 'custom') return null;
    if (!/^\d+$/.test(customStroops.trim())) {
      return `Custom fee must be a whole number of stroops (>= ${MIN_FEE_STROOPS}).`;
    }
    if (Number(customStroops.trim()) < MIN_FEE_STROOPS) {
      return `Custom fee must be at least ${MIN_FEE_STROOPS} stroops.`;
    }
    return null;
  }, [selectedTier, customStroops]);

  const selectTier = (tier: FeeTier) => {
    setSelectedTier(tier);
    if (tier === 'custom') {
      const candidate = customStroops.trim();
      if (/^\d+$/.test(candidate) && Number(candidate) >= MIN_FEE_STROOPS) {
        onChangeRef.current(candidate, 'custom');
      }
    } else {
      onChangeRef.current(tierFees[tier], tier);
    }
  };

  const handleRadioKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, current: FeeTier) => {
    const idx = TIER_ORDER.indexOf(current);
    let nextIdx = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIdx = (idx + 1) % TIER_ORDER.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIdx = (idx - 1 + TIER_ORDER.length) % TIER_ORDER.length;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = TIER_ORDER.length - 1;
    }

    if (nextIdx !== -1) {
      event.preventDefault();
      const nextTier = TIER_ORDER[nextIdx];
      if (nextTier) {
        selectTier(nextTier);
        radioRefs.current[nextTier]?.focus();
      }
    }
  };

  const handleCustomChange = (nextVal: string) => {
    setCustomStroops(nextVal);
    if (selectedTier !== 'custom') {
      setSelectedTier('custom');
    }
    const trimmed = nextVal.trim();
    if (/^\d+$/.test(trimmed) && Number(trimmed) >= MIN_FEE_STROOPS) {
      onChangeRef.current(trimmed, 'custom');
    }
  };

  const congestionVariant =
    congestionPercent === null
      ? 'neutral'
      : congestionPercent >= 80
        ? 'danger'
        : congestionPercent >= 50
          ? 'accent'
          : 'success';

  return (
    <div className={`loom-fee-selector ${className}`.trim()}>
      <div className="loom-fee-header">
        <span id={groupLabelId} className="loom-fee-title">
          Transaction Fee
        </span>
        <div className="loom-fee-badges">
          <StatusBadge variant="accent" className="loom-fee-network">
            {network}
          </StatusBadge>
          {congestionPercent !== null && (
            <StatusBadge variant={congestionVariant} className="loom-fee-congestion">
              Congestion: {congestionPercent}%
            </StatusBadge>
          )}
        </div>
      </div>

      {loading && (
        <Skeleton as="p" label="Loading Horizon fee stats..." className="loom-fee-loading" />
      )}

      {warning && (
        <p role="alert" className="loom-fee-warning">
          {warning}
        </p>
      )}

      <div role="radiogroup" aria-labelledby={groupLabelId} className="loom-fee-grid">
        {(['economy', 'standard', 'priority'] as const).map((tier) => {
          const isSelected = selectedTier === tier;
          const stroops = tierFees[tier];
          const meta = TIER_META[tier];
          return (
            <button
              key={tier}
              ref={(el) => {
                radioRefs.current[tier] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              className={`loom-fee-card ${isSelected ? 'loom-fee-card--selected' : ''}`.trim()}
              onClick={() => selectTier(tier)}
              onKeyDown={(e) => handleRadioKeyDown(e, tier)}
            >
              <span className="loom-fee-tier-name">
                {meta.label} <span className="loom-fee-percentile">({meta.percentile})</span>
              </span>
              <span className="loom-fee-stroops">{stroops} stroops</span>
              <span className="loom-fee-xlm">{stroopsToXlm(stroops)} XLM</span>
            </button>
          );
        })}

        <button
          ref={(el) => {
            radioRefs.current.custom = el;
          }}
          type="button"
          role="radio"
          aria-checked={selectedTier === 'custom'}
          tabIndex={selectedTier === 'custom' ? 0 : -1}
          className={`loom-fee-card ${selectedTier === 'custom' ? 'loom-fee-card--selected' : ''}`.trim()}
          onClick={() => selectTier('custom')}
          onKeyDown={(e) => handleRadioKeyDown(e, 'custom')}
        >
          <span className="loom-fee-tier-name">Custom</span>
          <span className="loom-fee-stroops">
            {customError ? 'Invalid' : `${customStroops.trim()} stroops`}
          </span>
          <span className="loom-fee-xlm">
            {customError ? 'Min 100 stroops' : `${stroopsToXlm(customStroops.trim())} XLM`}
          </span>
        </button>
      </div>

      {selectedTier === 'custom' && (
        <div className="loom-fee-custom-panel">
          <label htmlFor={customInputId} className="loom-fee-custom-label">
            Custom fee (stroops, min {MIN_FEE_STROOPS})
          </label>
          <div className="loom-fee-custom-row">
            <input
              id={customInputId}
              type="text"
              inputMode="numeric"
              className={`loom-fee-custom-input ${customError ? 'loom-fee-custom-input--invalid' : ''}`.trim()}
              value={customStroops}
              onChange={(e) => handleCustomChange(e.target.value)}
              aria-invalid={customError ? 'true' : 'false'}
              aria-describedby={customError ? customErrorId : undefined}
            />
            {!customError && (
              <span className="loom-fee-custom-xlm">{stroopsToXlm(customStroops.trim())} XLM</span>
            )}
          </div>
          {customError && (
            <p id={customErrorId} role="alert" className="loom-fee-error">
              {customError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
