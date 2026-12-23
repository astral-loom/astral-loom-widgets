import React, { useCallback, useRef } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { QRCodeSVG } from 'qrcode.react';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import { CopyButton, EmptyState, TruncatedKey } from '../primitives';
import { isPositiveStellarAmount } from '../utils/format';
import { sanitizeDisplayText, sanitizeImageUrl } from '../utils/sanitize';
import { sanitizeExportFilename, triggerBlobDownload } from '../utils/export';
import './QRPaymentRequest.css';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';
import type { Sep0007MemoType } from './QRPaymentScanner';

export interface QRPaymentRequestProps {
  /**
   * The Stellar public key to receive the payment.
   * Must be a valid 56-character `G`-prefixed Ed25519 StrKey.
   */
  destination: string;
  /** Optional positive decimal amount to request */
  amount?: string;
  /** The asset code (default: XLM) */
  assetCode?: string;
  /** Required for non-native assets per SEP-0007 */
  assetIssuer?: string;
  /** Optional memo value (defaults to `MEMO_TEXT`, max 28 UTF-8 bytes) */
  memo?: string;
  /** SEP-0007 memo type (default: `MEMO_TEXT` when `memo` is provided) */
  memoType?: Sep0007MemoType;
  /** Optional human-readable message to display to the payer (max 300 chars per SEP-0007) */
  msg?: string;
  /** Optional SEP-0007 origin domain (e.g. `pay.example.com`) */
  originDomain?: string;
  /**
   * Optional Stellar network. For non-mainnet networks (`testnet`, `futurenet`),
   * attaches `network_passphrase` automatically per SEP-0007.
   */
  network?: NetworkName;
  /** Optional explicit network passphrase override */
  networkPassphrase?: string;
  /** Size of the QR code in pixels */
  size?: number;
  /** Optional extra CSS class */
  className?: string;
  /** When true, displays a Copy URI button with live-region feedback */
  showCopyUri?: boolean;
  /** When true, displays a Download button to export the QR code graphic */
  showDownload?: boolean;
  /** Format for the download button(s) when `showDownload` is enabled (default: `'svg'`) */
  downloadFormat?: 'svg' | 'png' | 'both';
  /** When true, displays a direct `<a href={uri}>` link to open in a compatible wallet */
  showOpenWalletLink?: boolean;
  /**
   * Optional HTTPS or same-origin logo image URL embedded in the center of the QR code.
   * Automatically upgrades QR error correction to `'H'` when valid.
   */
  logoUrl?: string;
}

const MAX_MEMO_TEXT_BYTES = 28;
const MAX_UINT64 = 18446744073709551615n;
const MAX_SEP0007_MSG_LENGTH = 300;
const HEX_32_BYTES_PATTERN = /^[0-9a-fA-F]{64}$/;
const DOMAIN_PATTERN =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function isValidMemoId(value: string): boolean {
  if (!/^\d+$/.test(value)) return false;
  try {
    const parsed = BigInt(value);
    return parsed >= 0n && parsed <= MAX_UINT64;
  } catch {
    return false;
  }
}

function isValidMemoHash32(value: string): boolean {
  if (HEX_32_BYTES_PATTERN.test(value)) return true;

  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]{43}=?$/.test(normalized)) return false;
  const padded = normalized.length === 43 ? `${normalized}=` : normalized;
  try {
    const decoded = atob(padded);
    return decoded.length === 32;
  } catch {
    return false;
  }
}

function validateMemo(memo: string, memoType: Sep0007MemoType): string | null {
  switch (memoType) {
    case 'MEMO_TEXT':
      if (getUtf8ByteLength(memo) > MAX_MEMO_TEXT_BYTES) {
        return 'TEXT_TOO_LONG';
      }
      return null;
    case 'MEMO_ID':
      if (!isValidMemoId(memo)) {
        return 'MEMO_ID must be an unsigned 64-bit integer (0 to 18446744073709551615).';
      }
      return null;
    case 'MEMO_HASH':
    case 'MEMO_RETURN':
      if (!isValidMemoHash32(memo)) {
        return `${memoType} must be a 32-byte value encoded as 64 hex characters or base64.`;
      }
      return null;
  }
}

function isValidOriginDomain(domain: string): boolean {
  return DOMAIN_PATTERN.test(domain.trim());
}

function serializeSvgElement(svg: SVGSVGElement): string {
  const serializer = new XMLSerializer();
  let markup = serializer.serializeToString(svg);
  if (!markup.includes('xmlns="http://www.w3.org/2000/svg"')) {
    markup = markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return markup;
}

/**
 * Renders a SEP-0007 (`web+stellar:pay`) payment request as a scannable QR code.
 */
export function QRPaymentRequest({
  destination,
  amount,
  assetCode = 'XLM',
  assetIssuer,
  memo,
  memoType = 'MEMO_TEXT',
  msg,
  originDomain,
  network,
  networkPassphrase,
  size = 200,
  className = '',
  showCopyUri = false,
  showDownload = false,
  downloadFormat = 'svg',
  showOpenWalletLink = false,
  logoUrl,
}: QRPaymentRequestProps): React.ReactElement {
  const { messages, formatNumber } = useLoomLocale();
  const qrContainerRef = useRef<HTMLDivElement | null>(null);

  const handleDownloadSvg = useCallback(() => {
    const svg = qrContainerRef.current?.querySelector('svg');
    if (!svg) return;
    const svgMarkup = serializeSvgElement(svg);
    const filename = sanitizeExportFilename(
      `stellar-payment-${destination.slice(0, 8)}`,
      'svg',
      'stellar-payment',
    );
    triggerBlobDownload(svgMarkup, filename, 'image/svg+xml;charset=utf-8');
  }, [destination]);

  const handleDownloadPng = useCallback(() => {
    const svg = qrContainerRef.current?.querySelector('svg');
    if (!svg || typeof document === 'undefined' || typeof URL === 'undefined') return;
    if (typeof URL.createObjectURL !== 'function') return;

    const svgMarkup = serializeSvgElement(svg);
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    const image = new Image();
    const filename = sanitizeExportFilename(
      `stellar-payment-${destination.slice(0, 8)}`,
      'png',
      'stellar-payment',
    );

    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(image, 0, 0, size, size);
          if (typeof canvas.toBlob === 'function') {
            canvas.toBlob((pngBlob) => {
              if (pngBlob) {
                triggerBlobDownload(pngBlob, filename, 'image/png');
              }
            }, 'image/png');
          }
        }
      } finally {
        if (typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(svgUrl);
        }
      }
    };
    image.onerror = () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(svgUrl);
      }
    };
    image.src = svgUrl;
  }, [destination, size]);

  if (!StrKey.isValidEd25519PublicKey(destination)) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title={messages.invalidAddressTitle}
        titleClassName="loom-qr-error-title"
        message={messages.invalidAddressMessage}
        messageClassName="loom-qr-error-message"
      />
    );
  }

  const normalizedAsset = assetCode.trim() || 'XLM';
  const isNative = normalizedAsset.toUpperCase() === 'XLM' && !assetIssuer;

  if (!isNative && (!assetIssuer || !StrKey.isValidEd25519PublicKey(assetIssuer))) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title={messages.invalidIssuerTitle}
        titleClassName="loom-qr-error-title"
        message={interpolate(messages.invalidIssuerMessage, { assetCode: normalizedAsset })}
        messageClassName="loom-qr-error-message"
      />
    );
  }

  if (amount !== undefined && amount !== '' && !isPositiveStellarAmount(amount)) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title={messages.invalidAmountTitle}
        titleClassName="loom-qr-error-title"
        message={messages.invalidAmountMessage}
        messageClassName="loom-qr-error-message"
      />
    );
  }

  if (memo !== undefined && memo !== '') {
    const memoError = validateMemo(memo, memoType);
    if (memoError !== null) {
      const errorMessage =
        memoError === 'TEXT_TOO_LONG'
          ? interpolate(messages.invalidMemoMessage, { max: MAX_MEMO_TEXT_BYTES })
          : memoError;
      return (
        <EmptyState
          variant="error"
          className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
          title={messages.invalidMemoTitle}
          titleClassName="loom-qr-error-title"
          message={errorMessage}
          messageClassName="loom-qr-error-message"
        />
      );
    }
  }

  if (msg !== undefined && msg !== '' && msg.length > MAX_SEP0007_MSG_LENGTH) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title="Invalid message"
        titleClassName="loom-qr-error-title"
        message={`SEP-0007 msg cannot exceed ${MAX_SEP0007_MSG_LENGTH} characters.`}
        messageClassName="loom-qr-error-message"
      />
    );
  }

  if (originDomain !== undefined && originDomain !== '' && !isValidOriginDomain(originDomain)) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title="Invalid origin domain"
        titleClassName="loom-qr-error-title"
        message="Origin domain must be a valid domain name (for example, pay.example.com)."
        messageClassName="loom-qr-error-message"
      />
    );
  }

  const safeLogoUrl = logoUrl ? sanitizeImageUrl(logoUrl) : null;
  const qrLevel: 'M' | 'H' = safeLogoUrl ? 'H' : 'M';
  const logoSize = Math.max(16, Math.round(size * 0.2));

  const params = new URLSearchParams();
  params.set('destination', destination);
  if (amount) {
    params.set('amount', amount.trim());
  }
  if (!isNative && assetIssuer) {
    params.set('asset_code', normalizedAsset);
    params.set('asset_issuer', assetIssuer);
  }
  if (memo) {
    params.set('memo', memo);
    params.set('memo_type', memoType);
  }
  if (msg) {
    params.set('msg', msg);
  }
  if (originDomain) {
    params.set('origin_domain', originDomain.trim());
  }
  const resolvedPassphrase =
    networkPassphrase?.trim() ||
    (network && network !== 'mainnet' ? NETWORK_PRESETS[network].networkPassphrase : undefined);
  if (resolvedPassphrase) {
    params.set('network_passphrase', resolvedPassphrase);
  }

  const uri = `web+stellar:pay?${params.toString()}`;
  const displayMemo = memo ? sanitizeDisplayText(memo) : '';
  const displayMsg = msg ? sanitizeDisplayText(msg) : '';
  const hasActions = showCopyUri || showDownload || showOpenWalletLink;

  return (
    <div
      className={`loom-qr-request ${className}`.trim()}
      data-sep0007-uri={uri}
      data-qr-level={qrLevel}
    >
      <div className="loom-qr-container" ref={qrContainerRef}>
        <QRCodeSVG
          value={uri}
          size={size}
          level={qrLevel}
          includeMargin={true}
          {...(safeLogoUrl
            ? {
                imageSettings: {
                  src: safeLogoUrl,
                  height: logoSize,
                  width: logoSize,
                  excavate: true,
                },
              }
            : {})}
          title={interpolate(messages.paymentRequestTitle, { destination })}
        />
      </div>

      <div className="loom-qr-details">
        {amount && (
          <div className="loom-qr-amount">
            {formatNumber(Number(amount), {
              maximumFractionDigits: 7,
              minimumFractionDigits: Math.min(amount.split('.')[1]?.length ?? 0, 7),
            })}{' '}
            {normalizedAsset}
          </div>
        )}
        <div className="loom-qr-dest-label">{messages.destination}</div>
        <TruncatedKey
          as="div"
          value={destination}
          startChars={6}
          endChars={6}
          className="loom-qr-dest-value"
        />
        {memo && (
          <>
            <div className="loom-qr-memo-label">{messages.memo}</div>
            <div className="loom-qr-memo-value">{displayMemo}</div>
          </>
        )}
        {displayMsg && (
          <>
            <div className="loom-qr-msg-label">Message</div>
            <div className="loom-qr-msg-value">{displayMsg}</div>
          </>
        )}
      </div>

      {hasActions && (
        <div className="loom-qr-actions">
          {showCopyUri && (
            <CopyButton
              value={uri}
              label="Copy URI"
              copiedLabel="Copied!"
              copySuccessStatus="Payment URI copied to clipboard."
              ariaLabel="Copy payment URI"
              className="loom-qr-action-btn"
            />
          )}
          {showDownload && (downloadFormat === 'svg' || downloadFormat === 'both') && (
            <button type="button" className="loom-qr-action-btn" onClick={handleDownloadSvg}>
              Download SVG
            </button>
          )}
          {showDownload && (downloadFormat === 'png' || downloadFormat === 'both') && (
            <button type="button" className="loom-qr-action-btn" onClick={handleDownloadPng}>
              Download PNG
            </button>
          )}
          {showOpenWalletLink && (
            <a href={uri} className="loom-qr-action-btn loom-qr-wallet-link">
              Open in Wallet
            </a>
          )}
        </div>
      )}
    </div>
  );
}
