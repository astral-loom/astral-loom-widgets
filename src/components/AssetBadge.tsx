import React, { useState } from 'react';
import './AssetBadge.css';

export interface AssetBadgeProps {
  /** The asset code (e.g., 'XLM', 'USDC') */
  assetCode: string;
  /** The asset issuer's public key (omit only for native XLM) */
  issuer?: string;
  /** Optional URL to the asset's icon */
  iconUrl?: string;
  /** Size of the badge */
  size?: 'sm' | 'md' | 'lg';
  /** Optional extra CSS class */
  className?: string;
}

function truncateIssuer(issuer: string): string {
  if (issuer.length <= 12) return issuer;
  return `${issuer.substring(0, 4)}...${issuer.substring(issuer.length - 4)}`;
}

const NativeStellarIcon: React.FC = () => (
  <svg
    className="loom-asset-icon"
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="Stellar XLM"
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
  const [imgFailed, setImgFailed] = useState(false);

  // Only native when NO issuer is specified AND the asset code is XLM
  const isNative = !issuer && assetCode.trim().toUpperCase() === 'XLM';

  return (
    <div className={`loom-asset-badge loom-asset-badge-${size} ${className}`.trim()}>
      {iconUrl && !imgFailed ? (
        <img
          src={iconUrl}
          alt={assetCode}
          className="loom-asset-icon"
          onError={() => setImgFailed(true)}
        />
      ) : isNative ? (
        <NativeStellarIcon />
      ) : (
        <div className="loom-asset-icon-fallback" aria-hidden="true">
          {assetCode.trim().substring(0, 1).toUpperCase() || '?'}
        </div>
      )}
      <div className="loom-asset-info">
        <span className="loom-asset-code">{assetCode}</span>
        {issuer && (
          <span className="loom-asset-issuer" title={issuer}>
            {truncateIssuer(issuer)}
          </span>
        )}
        {isNative && <span className="loom-asset-issuer">Native</span>}
      </div>
    </div>
  );
}
