import React, { useState, useEffect } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { CopyButton, EmptyState, Skeleton, StatusBadge, TruncatedKey } from '../primitives';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import './AccountReserveCard.css';

const STROOPS_PER_XLM = 10_000_000n;
const BASE_RESERVE_STROOPS = 5_000_000n; // 0.5 XLM
const BASE_ACCOUNT_ENTRIES = 2n;

export interface AccountReserveCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  className?: string;
}

export interface ReserveSubentryRow {
  label: string;
  count: number;
  reserveStroops: bigint;
}

export interface ReserveBreakdown {
  totalBalanceStroops: bigint;
  minReserveStroops: bigint;
  sellingLiabilitiesStroops: bigint;
  spendableStroops: bigint;
  subentries: ReserveSubentryRow[];
}

export function parseXlmToStroops(amount: string): bigint {
  const trimmed = amount.trim();
  if (!trimmed) return 0n;
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(7, '0').slice(0, 7);
  const stroops = BigInt(wholePart || '0') * STROOPS_PER_XLM + BigInt(paddedFrac || '0');
  return negative ? -stroops : stroops;
}

export function formatStroops(stroops: bigint): string {
  const negative = stroops < 0n;
  const abs = negative ? -stroops : stroops;
  const whole = abs / STROOPS_PER_XLM;
  const frac = (abs % STROOPS_PER_XLM).toString().padStart(7, '0').replace(/0+$/, '');
  const formatted = frac ? `${whole.toString()}.${frac}` : whole.toString();
  return negative ? `-${formatted}` : formatted;
}

export function calculateReserveBreakdown(
  account: Pick<
    Horizon.AccountResponse,
    'id' | 'balances' | 'subentry_count' | 'signers' | 'data_attr'
  > & {
    num_sponsoring?: number;
    num_sponsored?: number;
  },
): ReserveBreakdown {
  const nativeBalance = account.balances.find((b) => b.asset_type === 'native');
  const totalBalanceStroops = nativeBalance ? parseXlmToStroops(nativeBalance.balance) : 0n;
  const sellingLiabilitiesStroops =
    nativeBalance && 'selling_liabilities' in nativeBalance && nativeBalance.selling_liabilities
      ? parseXlmToStroops(nativeBalance.selling_liabilities)
      : 0n;

  const subentryCount = account.subentry_count ?? 0;
  const numSponsoring = account.num_sponsoring ?? 0;
  const numSponsored = account.num_sponsored ?? 0;

  const trustlinesCount = account.balances.filter((b) => b.asset_type !== 'native').length;
  const signersCount = account.signers
    ? account.signers.filter((s) => s.key !== account.id).length
    : 0;
  const dataCount = Object.keys(account.data_attr ?? {}).length;
  const offersCount = Math.max(0, subentryCount - trustlinesCount - signersCount - dataCount);

  const effectiveEntries =
    BASE_ACCOUNT_ENTRIES + BigInt(subentryCount) + BigInt(numSponsoring) - BigInt(numSponsored);
  const minReserveStroops = (effectiveEntries > 0n ? effectiveEntries : 0n) * BASE_RESERVE_STROOPS;

  const lockedStroops = minReserveStroops + sellingLiabilitiesStroops;
  const spendableStroops =
    totalBalanceStroops > lockedStroops ? totalBalanceStroops - lockedStroops : 0n;

  const subentries: ReserveSubentryRow[] = [
    {
      label: 'Base Account',
      count: Number(BASE_ACCOUNT_ENTRIES),
      reserveStroops: BASE_ACCOUNT_ENTRIES * BASE_RESERVE_STROOPS,
    },
    {
      label: 'Trustlines',
      count: trustlinesCount,
      reserveStroops: BigInt(trustlinesCount) * BASE_RESERVE_STROOPS,
    },
    {
      label: 'Offers',
      count: offersCount,
      reserveStroops: BigInt(offersCount) * BASE_RESERVE_STROOPS,
    },
    {
      label: 'Signers',
      count: signersCount,
      reserveStroops: BigInt(signersCount) * BASE_RESERVE_STROOPS,
    },
    {
      label: 'Data',
      count: dataCount,
      reserveStroops: BigInt(dataCount) * BASE_RESERVE_STROOPS,
    },
    {
      label: 'Sponsoring',
      count: numSponsoring,
      reserveStroops: BigInt(numSponsoring) * BASE_RESERVE_STROOPS,
    },
  ];

  if (numSponsored > 0) {
    subentries.push({
      label: 'Sponsored',
      count: numSponsored,
      reserveStroops: -BigInt(numSponsored) * BASE_RESERVE_STROOPS,
    });
  }

  return {
    totalBalanceStroops,
    minReserveStroops,
    sellingLiabilitiesStroops,
    spendableStroops,
    subentries,
  };
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as {
    response?: { status?: number };
    status?: number;
    name?: string;
  };
  return (
    candidate.response?.status === 404 ||
    candidate.status === 404 ||
    candidate.name === 'NotFoundError'
  );
}

function computeBarPercentages(breakdown: ReserveBreakdown): {
  reservedPct: number;
  liabilitiesPct: number;
  spendablePct: number;
} {
  const { totalBalanceStroops, minReserveStroops, sellingLiabilitiesStroops, spendableStroops } =
    breakdown;
  if (totalBalanceStroops <= 0n) {
    return { reservedPct: 0, liabilitiesPct: 0, spendablePct: 0 };
  }

  const displayedReserved =
    minReserveStroops > totalBalanceStroops ? totalBalanceStroops : minReserveStroops;
  const remainingAfterReserve = totalBalanceStroops - displayedReserved;
  const displayedLiabilities =
    sellingLiabilitiesStroops > remainingAfterReserve
      ? remainingAfterReserve
      : sellingLiabilitiesStroops;

  const toPct = (part: bigint) => Number((part * 10_000n) / totalBalanceStroops) / 100;

  return {
    reservedPct: toPct(displayedReserved),
    liabilitiesPct: toPct(displayedLiabilities),
    spendablePct: toPct(spendableStroops),
  };
}

export function AccountReserveCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  className = '',
}: AccountReserveCardProps): React.ReactElement {
  const [breakdown, setBreakdown] = useState<ReserveBreakdown | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!publicKey) {
      setBreakdown(null);
      setError('No Stellar public key provided.');
      setLoading(false);
      return;
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setBreakdown(null);
      setError('Invalid Stellar public key.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function fetchReserve() {
      setLoading(true);
      setError(null);

      try {
        const url = horizonUrl || NETWORK_PRESETS[network].horizonUrl;
        const server = new Horizon.Server(url);
        cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(
          () => server.accounts().accountId(publicKey).call(),
          { signal },
        );

        if (!signal.aborted) {
          setBreakdown(calculateReserveBreakdown(account));
        }
      } catch (err: unknown) {
        if (!signal.aborted) {
          if (isNotFoundError(err)) {
            setError(
              `Account not found on ${network}. It may be unfunded (minimum 1 XLM required to activate).`,
            );
          } else {
            const errorMsg = err instanceof Error ? err.message : 'Failed to fetch account reserve';
            setError(errorMsg);
          }
          setBreakdown(null);
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchReserve();

    return () => {
      controller.abort();
    };
  }, [publicKey, network, horizonUrl]);

  const percentages = breakdown ? computeBarPercentages(breakdown) : null;
  const barSummary = breakdown
    ? `Total balance ${formatStroops(breakdown.totalBalanceStroops)} XLM: ${formatStroops(breakdown.minReserveStroops)} XLM reserved, ${formatStroops(breakdown.sellingLiabilitiesStroops)} XLM in selling liabilities, ${formatStroops(breakdown.spendableStroops)} XLM spendable.`
    : '';

  return (
    <div className={`loom-reserve-card ${className}`.trim()}>
      <div className="loom-reserve-header">
        <h3>XLM Reserve Breakdown</h3>
        <StatusBadge variant="accent" className="loom-network-pill">
          {network}
        </StatusBadge>
      </div>

      {publicKey && (
        <div className="loom-reserve-key-row">
          <TruncatedKey value={publicKey} className="loom-reserve-key" />
          <CopyButton value={publicKey} className="loom-copy-btn" ariaLabel="Copy public key" />
        </div>
      )}

      {loading && (
        <Skeleton as="p" label="Loading reserve breakdown..." className="loom-reserve-status" />
      )}

      {error && (
        <EmptyState variant="error" className="loom-reserve-error">
          {error}
        </EmptyState>
      )}

      {!loading && !error && breakdown && percentages && (
        <div className="loom-reserve-content">
          <div className="loom-reserve-summary">
            <div className="loom-reserve-metric">
              <span className="loom-reserve-metric-label">Spendable</span>
              <strong className="loom-reserve-metric-value loom-reserve-metric-spendable">
                {formatStroops(breakdown.spendableStroops)} XLM
              </strong>
            </div>
            <div className="loom-reserve-metric">
              <span className="loom-reserve-metric-label">Total Balance</span>
              <span className="loom-reserve-metric-value">
                {formatStroops(breakdown.totalBalanceStroops)} XLM
              </span>
            </div>
          </div>

          <div className="loom-reserve-bar-section">
            <div className="loom-reserve-bar" role="img" aria-label={barSummary}>
              {percentages.reservedPct > 0 && (
                <div
                  className="loom-reserve-segment loom-reserve-segment-reserved"
                  ref={(node) => {
                    if (node) node.style.width = `${percentages.reservedPct}%`;
                  }}
                />
              )}
              {percentages.liabilitiesPct > 0 && (
                <div
                  className="loom-reserve-segment loom-reserve-segment-liabilities"
                  ref={(node) => {
                    if (node) node.style.width = `${percentages.liabilitiesPct}%`;
                  }}
                />
              )}
              {percentages.spendablePct > 0 && (
                <div
                  className="loom-reserve-segment loom-reserve-segment-spendable"
                  ref={(node) => {
                    if (node) node.style.width = `${percentages.spendablePct}%`;
                  }}
                />
              )}
            </div>
            <p className="loom-sr-only">{barSummary}</p>

            <ul className="loom-reserve-legend" aria-label="Balance allocation">
              <li className="loom-reserve-legend-item">
                <span
                  className="loom-reserve-dot loom-reserve-segment-reserved"
                  aria-hidden="true"
                />
                <span>Reserved: {formatStroops(breakdown.minReserveStroops)} XLM</span>
              </li>
              <li className="loom-reserve-legend-item">
                <span
                  className="loom-reserve-dot loom-reserve-segment-liabilities"
                  aria-hidden="true"
                />
                <span>
                  Selling Liabilities: {formatStroops(breakdown.sellingLiabilitiesStroops)} XLM
                </span>
              </li>
              <li className="loom-reserve-legend-item">
                <span
                  className="loom-reserve-dot loom-reserve-segment-spendable"
                  aria-hidden="true"
                />
                <span>Spendable: {formatStroops(breakdown.spendableStroops)} XLM</span>
              </li>
            </ul>
          </div>

          <table className="loom-reserve-table">
            <caption className="loom-sr-only">Itemized XLM subentry reserves</caption>
            <thead>
              <tr>
                <th scope="col">Entry Type</th>
                <th scope="col">Count</th>
                <th scope="col">Reserve (XLM)</th>
              </tr>
            </thead>
            <tbody>
              {breakdown.subentries.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td className="loom-reserve-num">{row.count}</td>
                  <td className="loom-reserve-num">{formatStroops(row.reserveStroops)} XLM</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>
                  Minimum Reserve
                </th>
                <td className="loom-reserve-num">
                  {formatStroops(breakdown.minReserveStroops)} XLM
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
