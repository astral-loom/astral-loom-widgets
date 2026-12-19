import React, { useEffect, useId, useRef, useState } from 'react';
import type { NetworkName } from '../network';
import './SponsorshipStatusBadge.css';

export const STELLAR_BASE_RESERVE_XLM = 0.5;

export interface SponsorshipStatusBadgeProps {
  /** G-prefixed public key of the account sponsoring this account or subentry */
  sponsor?: string;
  /** Number of ledger entries this account is sponsoring for others */
  numSponsoring?: number;
  /** Number of ledger entries on this account sponsored by others */
  numSponsored?: number;
  /** Stellar network used to build explorer links (default: 'testnet') */
  network?: NetworkName;
  /** Optional callback invoked when the user clicks Revoke sponsorship */
  onRevoke?: () => Promise<void> | void;
  /** Optional extra CSS class */
  className?: string;
}

export function calculateSponsoredReserveXlm(entryCount: number): number {
  if (!Number.isFinite(entryCount) || entryCount <= 0) return 0;
  return Number((Math.floor(entryCount) * STELLAR_BASE_RESERVE_XLM).toFixed(7));
}

export function formatReserveXlm(entryCount: number): string {
  const xlm = calculateSponsoredReserveXlm(entryCount);
  const formatted = Number.isInteger(xlm) ? String(xlm) : xlm.toFixed(1);
  return `${formatted} XLM`;
}

export function buildExplorerAccountUrl(
  accountId: string,
  network: NetworkName = 'testnet',
): string {
  const segment = network === 'mainnet' ? 'public' : 'testnet';
  return `https://stellar.expert/explorer/${segment}/account/${encodeURIComponent(accountId)}`;
}

function truncateKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export function SponsorshipStatusBadge({
  sponsor,
  numSponsoring = 0,
  numSponsored = 0,
  network = 'testnet',
  onRevoke,
  className = '',
}: SponsorshipStatusBadgeProps): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const popoverId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);

  const trimmedSponsor = sponsor?.trim() || '';
  const safeSponsoring = Math.max(
    0,
    Math.floor(Number.isFinite(numSponsoring) ? numSponsoring : 0),
  );
  const safeSponsored = Math.max(0, Math.floor(Number.isFinite(numSponsored) ? numSponsored : 0));

  const isSponsored = Boolean(trimmedSponsor) || safeSponsored > 0;
  const isSponsoring = safeSponsoring > 0;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  if (!isSponsored && !isSponsoring) {
    return null;
  }

  const handleRevoke = async () => {
    if (!onRevoke || revoking) return;
    setRevokeError(null);
    setRevoking(true);
    try {
      await onRevoke();
    } catch (err: unknown) {
      if (mountedRef.current) {
        setRevokeError(err instanceof Error ? err.message : 'Failed to revoke sponsorship.');
      }
    } finally {
      if (mountedRef.current) {
        setRevoking(false);
      }
    }
  };

  const sponsoringLabel = `Sponsoring ${safeSponsoring} ${safeSponsoring === 1 ? 'entry' : 'entries'} (${formatReserveXlm(safeSponsoring)})`;
  const sponsoredLabel = trimmedSponsor
    ? `Sponsored by ${truncateKey(trimmedSponsor)}`
    : `Sponsored ${safeSponsored} ${safeSponsored === 1 ? 'entry' : 'entries'} (${formatReserveXlm(safeSponsored)})`;

  return (
    <div ref={wrapperRef} className={`loom-sponsorship-wrapper ${className}`.trim()}>
      {isSponsored && (
        <button
          type="button"
          className="loom-sponsorship-pill loom-sponsorship-pill--sponsored"
          aria-expanded={open}
          aria-controls={popoverId}
          title={trimmedSponsor || sponsoredLabel}
          onClick={() => setOpen((prev) => !prev)}
        >
          {sponsoredLabel}
        </button>
      )}

      {isSponsoring && (
        <button
          type="button"
          className="loom-sponsorship-pill loom-sponsorship-pill--sponsoring"
          aria-expanded={open}
          aria-controls={popoverId}
          onClick={() => setOpen((prev) => !prev)}
        >
          {sponsoringLabel}
        </button>
      )}

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Stellar reserve sponsorship details"
          className="loom-sponsorship-popover"
        >
          <p className="loom-sponsorship-popover-title">Reserve Sponsorship Details</p>

          {trimmedSponsor && (
            <div className="loom-sponsorship-detail-row">
              <span className="loom-sponsorship-detail-label">Sponsor Account</span>
              <span className="loom-sponsorship-detail-value">{trimmedSponsor}</span>
            </div>
          )}

          {safeSponsored > 0 && (
            <div className="loom-sponsorship-detail-row">
              <span className="loom-sponsorship-detail-label">Sponsored Reserves</span>
              <span>
                {safeSponsored} {safeSponsored === 1 ? 'entry' : 'entries'} (
                {formatReserveXlm(safeSponsored)})
              </span>
            </div>
          )}

          {safeSponsoring > 0 && (
            <div className="loom-sponsorship-detail-row">
              <span className="loom-sponsorship-detail-label">Sponsoring For Others</span>
              <span>
                {safeSponsoring} {safeSponsoring === 1 ? 'entry' : 'entries'} (
                {formatReserveXlm(safeSponsoring)})
              </span>
            </div>
          )}

          {revokeError && (
            <p className="loom-sponsorship-error" role="alert">
              {revokeError}
            </p>
          )}

          {(trimmedSponsor || onRevoke) && (
            <div className="loom-sponsorship-actions">
              {trimmedSponsor && (
                <a
                  href={buildExplorerAccountUrl(trimmedSponsor, network)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="loom-sponsorship-link"
                >
                  View sponsor on Stellar Expert
                </a>
              )}
              {onRevoke && (
                <button
                  type="button"
                  className="loom-sponsorship-revoke-btn"
                  onClick={() => void handleRevoke()}
                  disabled={revoking}
                >
                  {revoking ? 'Revoking...' : 'Revoke sponsorship'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
