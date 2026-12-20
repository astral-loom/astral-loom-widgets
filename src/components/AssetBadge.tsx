import React, { useEffect, useState } from 'react';
import { TruncatedKey } from '../primitives';
import { sanitizeDisplayText, sanitizeImageUrl } from '../utils/sanitize';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';
import './AssetBadge.css';

export type AssetBadgeVariant = 'classic' | 'sac' | 'lp';

export interface AssetBadgePairAsset {
  /** Secondary asset code in a liquidity pool pair (e.g., 'USDC') */
  assetCode: string;
  /** Secondary asset issuer's public key (omit only for native XLM) */
  issuer?: string | undefined;
  /** Optional HTTPS or same-origin URL to the secondary asset's icon */
  iconUrl?: string | undefined;
}

export interface AssetBadgeProps {
  /** The asset code (e.g., 'XLM', 'USDC') */
  assetCode: string;
  /** The asset issuer's public key (omit only for native XLM) */
  issuer?: string | undefined;
  /**
   * Optional URL to the asset's icon. Only `https:` URLs and same-origin `/` paths
   * are rendered; anything else (script URLs, `data:` and so on) shows the
   * fallback glyph instead.
   */
  iconUrl?: string | undefined;
  /** Size of the badge */
  size?: 'sm' | 'md' | 'lg';
  /** Badge display mode: classic asset (default), Soroban SAC token, or AMM LP pair */
  variant?: AssetBadgeVariant;
  /** Secondary asset for AMM Liquidity Pool (`variant="lp"`) dual-asset pair mode */
  pairAsset?: AssetBadgePairAsset | undefined;
  /** Pool fee in basis points (e.g., `30` renders as `0.3%`) for `variant="lp"` */
  feeBps?: number | undefined;
  /** Soroban contract ID (`C...`) displayed as a truncated tooltip in `variant="sac"` */
  contractId?: string | undefined;
  /** Optional extra CSS class */
  className?: string;
}

/** Stellar asset codes are at most 12 characters (alphanum12). */
const MAX_ASSET_CODE_LENGTH = 12;

/** Formats fee basis points (e.g. `30` -> `'0.3%'`, `5` -> `'0.05%'`, `100` -> `'1%'`). */
export function formatFeeBps(feeBps: number): string {
  const pct = Number((feeBps / 100).toFixed(4));
  return `${pct}%`;
}

const NativeStellarIcon: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { messages } = useLoomLocale();
  return (
    <svg
      className={`loom-asset-icon ${className}`.trim()}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={messages.stellarXlm}
    >
      <circle cx="16" cy="16" r="16" fill="#0f172a" />
      <path
        d="M23.5 9.2L8.5 16.9M23.5 15.1L8.5 22.8"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="5.5" stroke="#ffffff" strokeWidth="1.9" />
    </svg>
  );
};

interface AssetIconProps {
  displayCode: string;
  safeIconUrl: string | null;
  isNative: boolean;
  failed: boolean;
  onError: () => void;
  className?: string;
}

function AssetIcon({
  displayCode,
  safeIconUrl,
  isNative,
  failed,
  onError,
  className = '',
}: AssetIconProps): React.ReactElement {
  if (safeIconUrl && !failed) {
    return (
      <img
        src={safeIconUrl}
        alt={displayCode}
        className={`loom-asset-icon ${className}`.trim()}
        onError={onError}
      />
    );
  }
  if (isNative) {
    return <NativeStellarIcon className={className} />;
  }
  return (
    <div className={`loom-asset-icon-fallback ${className}`.trim()} aria-hidden="true">
      {Array.from(displayCode)[0]?.toUpperCase() || '?'}
    </div>
  );
}

export function AssetBadge({
  assetCode,
  issuer,
  iconUrl,
  size = 'md',
  variant = 'classic',
  pairAsset,
  feeBps,
  contractId,
  className = '',
}: AssetBadgeProps): React.ReactElement {
  const { messages } = useLoomLocale();
  const [primaryImgFailed, setPrimaryImgFailed] = useState(false);
  const [pairImgFailed, setPairImgFailed] = useState(false);

  // Asset codes and icon URLs come from untrusted metadata (stellar.toml, the
  // ledger), so both are sanitized before they reach the DOM.
  const safeIconUrl = sanitizeImageUrl(iconUrl);
  const displayCode = sanitizeDisplayText(assetCode, MAX_ASSET_CODE_LENGTH);
  const trimmedIssuer = issuer?.trim() || undefined;
  const trimmedContractId = contractId?.trim() || undefined;

  const pairSafeIconUrl = sanitizeImageUrl(pairAsset?.iconUrl);
  const pairDisplayCode = pairAsset
    ? sanitizeDisplayText(pairAsset.assetCode, MAX_ASSET_CODE_LENGTH)
    : '';
  const pairTrimmedIssuer = pairAsset?.issuer?.trim() || undefined;

  // Only native when NO issuer is specified AND the asset code is XLM
  const isNative = !trimmedIssuer && displayCode.toUpperCase() === 'XLM';
  const isPairNative =
    Boolean(pairAsset) && !pairTrimmedIssuer && pairDisplayCode.toUpperCase() === 'XLM';

  useEffect(() => {
    setPrimaryImgFailed(false);
  }, [safeIconUrl]);

  useEffect(() => {
    setPairImgFailed(false);
  }, [pairSafeIconUrl]);

  const hasFeePill =
    variant === 'lp' && feeBps !== undefined && Number.isFinite(feeBps) && feeBps >= 0;

  const variantClass = variant !== 'classic' ? `loom-asset-badge-${variant}` : '';

  return (
    <div
      className={`loom-asset-badge loom-asset-badge-${size} ${variantClass} ${className}`.trim()}
    >
      {variant === 'lp' && pairAsset ? (
        <div className="loom-asset-icon-pair">
          <AssetIcon
            displayCode={displayCode}
            safeIconUrl={safeIconUrl}
            isNative={isNative}
            failed={primaryImgFailed}
            onError={() => setPrimaryImgFailed(true)}
            className="loom-asset-icon-pair-primary"
          />
          <AssetIcon
            displayCode={pairDisplayCode}
            safeIconUrl={pairSafeIconUrl}
            isNative={isPairNative}
            failed={pairImgFailed}
            onError={() => setPairImgFailed(true)}
            className="loom-asset-icon-pair-secondary"
          />
        </div>
      ) : (
        <AssetIcon
          displayCode={displayCode}
          safeIconUrl={safeIconUrl}
          isNative={isNative}
          failed={primaryImgFailed}
          onError={() => setPrimaryImgFailed(true)}
        />
      )}

      <div className="loom-asset-info">
        <div className="loom-asset-header">
          <span className="loom-asset-code">
            {variant === 'lp' && pairAsset ? `${displayCode} / ${pairDisplayCode}` : displayCode}
          </span>
          {variant === 'sac' && <span className="loom-asset-sac-chip">SAC</span>}
          {hasFeePill && <span className="loom-asset-fee-pill">{formatFeeBps(feeBps)}</span>}
        </div>

        {variant === 'sac' ? (
          trimmedContractId ? (
            <TruncatedKey
              value={trimmedContractId}
              className="loom-asset-issuer loom-asset-contract"
            />
          ) : trimmedIssuer ? (
            <TruncatedKey value={trimmedIssuer} className="loom-asset-issuer" />
          ) : null
        ) : variant === 'lp' ? (
          trimmedContractId ? (
            <TruncatedKey
              value={trimmedContractId}
              className="loom-asset-issuer loom-asset-contract"
            />
          ) : null
        ) : (
          <>
            {trimmedIssuer && <TruncatedKey value={trimmedIssuer} className="loom-asset-issuer" />}
            {isNative && <span className="loom-asset-issuer">{messages.native}</span>}
          </>
        )}
      </div>
    </div>
  );
}
