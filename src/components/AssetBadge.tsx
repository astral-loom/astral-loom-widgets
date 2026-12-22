import React, { useState } from 'react';
import { TruncatedKey } from '../primitives';
import './AssetBadge.css';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';
import { sanitizeImageUrl, sanitizeDisplayText } from '../utils/sanitize';

export interface AssetBadgeProps {
  /** The asset code (e.g., 'XLM', 'USDC') */
  assetCode: string;
  /** The asset issuer's public key (omit only for native XLM) */
  issuer?: string | undefined;
  /** Optional URL to the asset's icon */
  iconUrl?: string;
  /** Size of the badge */
  size?: 'sm' | 'md' | 'lg';
  /** Optional extra CSS class */
  className?: string;
}

const NativeStellarIcon: React.FC = () => (
  <svg
    className="loom-asset-icon"
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label={useLoomLocale().messages.stellarXlm}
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

export function AssetBadge({
  assetCode,
  issuer,
  iconUrl,
  size = 'md',
  className = '',
}: AssetBadgeProps): React.ReactElement {
  const { messages } = useLoomLocale();
  const [imgFailed, setImgFailed] = useState(false);
  const safeIconUrl = sanitizeImageUrl(iconUrl);
  const displayCode = sanitizeDisplayText(assetCode);

  // Only native when NO issuer is specified AND the asset code is XLM
  const isNative = !issuer && displayCode.toUpperCase() === 'XLM';

  return (
    <div className={`loom-asset-badge loom-asset-badge-${size} ${className}`.trim()}>
      {safeIconUrl && !imgFailed ? (
        <img
          src={safeIconUrl as string}
          alt={displayCode}
          className="loom-asset-icon"
          onError={() => setImgFailed(true)}
        />
      ) : isNative ? (
        <NativeStellarIcon />
      ) : (
        <div className="loom-asset-icon-fallback" aria-hidden="true">
          {displayCode.substring(0, 1).toUpperCase() || '?'}
        </div>
      )}
      <div className="loom-asset-info">
        <span className="loom-asset-code">{displayCode}</span>
        {issuer && <TruncatedKey value={issuer} className="loom-asset-issuer" />}
        {isNative && <span className="loom-asset-issuer">{messages.native}</span>}
      </div>
    </div>
  );
}
