import React, { useEffect, useId, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { NetworkName } from '../network';
import { truncateKey } from '../primitives';
import './AddressDisplay.css';

export interface AddressDisplayProps {
  /** Stellar account (`G...`) or Soroban contract (`C...`) address */
  address: string;
  /** Network used for the explorer link (default: 'testnet') */
  network?: NetworkName;
  /** Number of leading characters to keep when truncating (default: 4) */
  startChars?: number;
  /** Number of trailing characters to keep when truncating (default: 4) */
  endChars?: number;
  /** Show the copy-to-clipboard button (default: true) */
  showCopy?: boolean;
  /** Show the Stellar Expert explorer link (default: true) */
  showExplorerLink?: boolean;
  /** Show the QR-code popover toggle (default: true) */
  showQrPopover?: boolean;
  /** Show a deterministic identicon-style avatar (default: false) */
  showAvatar?: boolean;
  /** Optional visible label rendered before the truncated address */
  label?: string;
  /** Optional extra CSS class */
  className?: string;
}

/**
 * Stellar Expert names the mainnet segment `public`, not `mainnet`:
 * https://stellar.expert/explorer/public/account/G...
 * Testnet and futurenet use their network names as-is.
 */
const EXPLORER_NETWORK_SEGMENT: Record<NetworkName, string> = {
  mainnet: 'public',
  testnet: 'testnet',
  futurenet: 'futurenet',
};

/**
 * Build the Stellar Expert explorer URL for an account (`G...`) or
 * contract (`C...`) address on the given network (default: testnet).
 * Any address not starting with `C` is treated as an account.
 */
export function stellarExpertUrl(address: string, network: NetworkName = 'testnet'): string {
  const trimmed = address.trim();
  const kind = trimmed.startsWith('C') ? 'contract' : 'account';
  const segment = EXPLORER_NETWORK_SEGMENT[network];
  return `https://stellar.expert/explorer/${segment}/${kind}/${encodeURIComponent(trimmed)}`;
}

const COPY_FEEDBACK_MS = 1800;

/** Deterministic hue (0-359) derived from the address, for the avatar. */
function addressHue(address: string): number {
  let hash = 0;
  for (let i = 0; i < address.length; i += 1) {
    hash = (hash * 31 + address.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

const CopyIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

const CheckIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ExplorerIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" strokeLinecap="round" />
    <path d="M15 3h6v6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M10 14 21 3" strokeLinecap="round" />
  </svg>
);

const QrIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M18 18h3v3h-3z" strokeLinecap="round" />
  </svg>
);

type CopyState = 'idle' | 'copied' | 'failed';

/**
 * A configurable pill showing a truncated Stellar account or contract
 * address, with copy-to-clipboard, a Stellar Expert explorer link, an
 * optional QR-code popover, and an optional deterministic avatar.
 */
export function AddressDisplay({
  address,
  network = 'testnet',
  startChars = 4,
  endChars = 4,
  showCopy = true,
  showExplorerLink = true,
  showQrPopover = true,
  showAvatar = false,
  label,
  className = '',
}: AddressDisplayProps): React.ReactElement {
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [qrOpen, setQrOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const qrButtonRef = useRef<HTMLButtonElement | null>(null);
  const popoverId = useId();

  const clearCopyTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  // Clear any pending copy-feedback timer on unmount so it cannot fire
  // (and set state) after the component is gone.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  // A new address invalidates prior copy feedback and an open QR popover.
  useEffect(() => {
    setCopyState('idle');
    setQrOpen(false);
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [address]);

  // Escape closes the QR popover and returns focus to its toggle.
  useEffect(() => {
    if (!qrOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setQrOpen(false);
        qrButtonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [qrOpen]);

  const scheduleCopyReset = () => {
    clearCopyTimer();
    timerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setCopyState('idle');
      }
      timerRef.current = null;
    }, COPY_FEEDBACK_MS);
  };

  const handleCopy = async () => {
    if (!address) return;
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      setCopyState('failed');
      scheduleCopyReset();
      return;
    }
    try {
      await navigator.clipboard.writeText(address);
      if (!mountedRef.current) return;
      setCopyState('copied');
    } catch {
      if (!mountedRef.current) return;
      setCopyState('failed');
    }
    scheduleCopyReset();
  };

  const hue = addressHue(address);
  const kindLabel = address.trim().startsWith('C') ? 'contract' : 'account';

  return (
    <span className={`loom-address-display ${className}`.trim()}>
      <span
        className="loom-address-pill"
        role="group"
        aria-label={label ? `${label}: ${address}` : `Stellar ${kindLabel} address ${address}`}
      >
        {showAvatar && (
          <span
            className="loom-address-avatar"
            aria-hidden="true"
            ref={(node) => {
              if (node)
                node.style.background = `linear-gradient(135deg, hsl(${hue} 70% 45%), hsl(${(hue + 60) % 360} 70% 35%))`;
            }}
          >
            {address.slice(0, 2).toUpperCase()}
          </span>
        )}
        {label && <span className="loom-address-label">{label}</span>}
        <code className="loom-address-value" title={address}>
          {truncateKey(address, startChars, endChars)}
        </code>
        {showCopy && (
          <button
            type="button"
            className="loom-address-action"
            onClick={() => void handleCopy()}
            aria-label={`Copy address ${address}`}
            title="Copy address"
          >
            {copyState === 'copied' ? <CheckIcon /> : <CopyIcon />}
          </button>
        )}
        {showExplorerLink && (
          <a
            className="loom-address-action"
            href={stellarExpertUrl(address, network)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`View address ${address} on Stellar Expert (${network})`}
            title="View on Stellar Expert"
          >
            <ExplorerIcon />
          </a>
        )}
        {showQrPopover && (
          <button
            type="button"
            ref={qrButtonRef}
            className="loom-address-action"
            onClick={() => setQrOpen((open) => !open)}
            aria-haspopup="dialog"
            aria-expanded={qrOpen}
            aria-controls={popoverId}
            aria-label={`Show QR code for address ${address}`}
            title="Show QR code"
          >
            <QrIcon />
          </button>
        )}
        <span className="loom-address-sr-only" role="status" aria-live="polite" aria-atomic="true">
          {copyState === 'copied'
            ? 'Address copied to clipboard.'
            : copyState === 'failed'
              ? 'Copy failed.'
              : ''}
        </span>
      </span>
      {showQrPopover && qrOpen && (
        <span
          id={popoverId}
          className="loom-address-qr-popover"
          role="dialog"
          aria-label={`QR code for address ${address}`}
        >
          <span className="loom-address-qr-code">
            <QRCodeSVG
              value={address}
              size={160}
              level="M"
              includeMargin={true}
              title={`QR code for ${address}`}
            />
          </span>
          <code className="loom-address-qr-value" title={address}>
            {truncateKey(address, startChars, endChars)}
          </code>
        </span>
      )}
    </span>
  );
}
