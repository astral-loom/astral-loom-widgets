import React, { useEffect, useId, useRef, useState } from 'react';
import type { NetworkName } from '../network';
import { CopyButton, TruncatedKey } from '../primitives';
import { sanitizeDisplayText, sanitizeImageUrl } from '../utils/sanitize';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';
import './AssetBadge.css';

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
  /**
   * When true, renders the badge as a keyboard-accessible button that opens an
   * asset details popover with the full code, copyable issuer, optional domain,
   * and Stellar Expert explorer link.
   */
  interactive?: boolean;
  /** Stellar network used for the Stellar Expert explorer link (default: 'testnet') */
  network?: NetworkName;
  /** Optional home domain (e.g., 'centre.io') displayed as a badge in the details popover */
  domain?: string | undefined;
  /** Optional extra CSS class */
  className?: string;
}

/** Stellar asset codes are at most 12 characters (alphanum12). */
const MAX_ASSET_CODE_LENGTH = 12;
const MAX_DOMAIN_LENGTH = 253;

const EXPLORER_NETWORK_SEGMENT: Record<NetworkName, string> = {
  mainnet: 'public',
  testnet: 'testnet',
  futurenet: 'futurenet',
};

/**
 * Builds the Stellar Expert asset explorer URL for native XLM or an issued asset.
 */
export function stellarExpertAssetUrl(
  assetCode: string,
  issuer?: string,
  network: NetworkName = 'testnet',
): string {
  const segment = EXPLORER_NETWORK_SEGMENT[network];
  const code = assetCode.trim();
  const trimmedIssuer = issuer?.trim();
  if (!trimmedIssuer && code.toUpperCase() === 'XLM') {
    return `https://stellar.expert/explorer/${segment}/asset/XLM`;
  }
  if (trimmedIssuer) {
    return `https://stellar.expert/explorer/${segment}/asset/${encodeURIComponent(code)}-${encodeURIComponent(trimmedIssuer)}`;
  }
  return `https://stellar.expert/explorer/${segment}/asset/${encodeURIComponent(code)}`;
}

const NativeStellarIcon: React.FC = () => {
  const { messages } = useLoomLocale();
  return (
    <svg
      className="loom-asset-icon"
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

export function AssetBadge({
  assetCode,
  issuer,
  iconUrl,
  size = 'md',
  interactive = false,
  network = 'testnet',
  domain,
  className = '',
}: AssetBadgeProps): React.ReactElement {
  const { messages } = useLoomLocale();
  const [imgFailed, setImgFailed] = useState(false);
  const [open, setOpen] = useState(false);

  const popoverId = useId();
  const containerRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Asset codes, domains, and icon URLs come from untrusted metadata
  // (stellar.toml, the ledger), so sanitize before rendering.
  const safeIconUrl = sanitizeImageUrl(iconUrl);
  const displayCode = sanitizeDisplayText(assetCode, MAX_ASSET_CODE_LENGTH);
  const displayDomain = domain ? sanitizeDisplayText(domain, MAX_DOMAIN_LENGTH) : '';
  const trimmedIssuer = issuer?.trim() || undefined;

  // Only native when NO issuer is specified AND the asset code is XLM
  const isNative = !trimmedIssuer && displayCode.toUpperCase() === 'XLM';

  useEffect(() => {
    setImgFailed(false);
  }, [safeIconUrl]);

  useEffect(() => {
    if (!interactive || !open) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleOutsideClick = (event: Event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handleOutsideClick);
    document.addEventListener('mousedown', handleOutsideClick);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handleOutsideClick);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [interactive, open]);

  const badgeContent = (
    <>
      {safeIconUrl && !imgFailed ? (
        <img
          src={safeIconUrl}
          alt={displayCode}
          className="loom-asset-icon"
          onError={() => setImgFailed(true)}
        />
      ) : isNative ? (
        <NativeStellarIcon />
      ) : (
        <div className="loom-asset-icon-fallback" aria-hidden="true">
          {Array.from(displayCode)[0]?.toUpperCase() || '?'}
        </div>
      )}
      <div className="loom-asset-info">
        <span className="loom-asset-code">{displayCode}</span>
        {trimmedIssuer && <TruncatedKey value={trimmedIssuer} className="loom-asset-issuer" />}
        {isNative && <span className="loom-asset-issuer">{messages.native}</span>}
      </div>
    </>
  );

  if (!interactive) {
    return (
      <div className={`loom-asset-badge loom-asset-badge-${size} ${className}`.trim()}>
        {badgeContent}
      </div>
    );
  }

  const explorerUrl =
    isNative || trimmedIssuer ? stellarExpertAssetUrl(displayCode, trimmedIssuer, network) : null;

  return (
    <span ref={containerRef} className="loom-asset-badge-popover-wrap">
      <button
        ref={triggerRef}
        type="button"
        className={`loom-asset-badge loom-asset-badge-${size} loom-asset-badge-interactive ${className}`.trim()}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
      >
        {badgeContent}
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={`${displayCode} asset details`}
          className="loom-asset-popover"
        >
          <div className="loom-asset-popover-header">
            <span className="loom-asset-popover-code">{displayCode}</span>
            {displayDomain && <span className="loom-asset-popover-domain">{displayDomain}</span>}
          </div>

          {isNative && (
            <div className="loom-asset-popover-section">
              <span className="loom-asset-popover-label">{messages.asset}</span>
              <span className="loom-asset-popover-native">{messages.native}</span>
            </div>
          )}

          {trimmedIssuer && (
            <div className="loom-asset-popover-section">
              <span className="loom-asset-popover-label">Issuer</span>
              <div className="loom-asset-popover-issuer-row">
                <code className="loom-asset-popover-issuer">{trimmedIssuer}</code>
                <CopyButton
                  value={trimmedIssuer}
                  label={messages.copyLabel}
                  copiedLabel={messages.copiedLabel}
                  copySuccessStatus={messages.copySuccessStatus}
                  ariaLabel={`Copy ${displayCode} issuer`}
                  className="loom-asset-popover-copy"
                />
              </div>
            </div>
          )}

          {explorerUrl && (
            <div className="loom-asset-popover-footer">
              <a
                className="loom-asset-popover-link"
                href={explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                View on Stellar Expert
              </a>
            </div>
          )}
        </div>
      )}
    </span>
  );
}
