import React from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { QRCodeSVG } from 'qrcode.react';
import { EmptyState, TruncatedKey } from '../primitives';
import './QRPaymentRequest.css';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';
import { sanitizeDisplayText } from '../utils/sanitize';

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
  /** Optional text memo (max 28 UTF-8 bytes) */
  memo?: string;
  /** Size of the QR code in pixels */
  size?: number;
  /** Optional extra CSS class */
  className?: string;
}

const MAX_MEMO_TEXT_BYTES = 28;

function isValidAmount(amount: string): boolean {
  const trimmed = amount.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(trimmed)) return false;
  const [whole, fraction = ''] = trimmed.split('.');
  const stroops = BigInt(whole ?? '0') * 10000000n + BigInt(fraction.padEnd(7, '0'));
  return stroops > 0n && stroops <= 9223372036854775807n;
}

function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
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
  size = 200,
  className = '',
}: QRPaymentRequestProps): React.ReactElement {
  const { messages, formatNumber } = useLoomLocale();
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

  if (amount !== undefined && amount !== '' && !isValidAmount(amount)) {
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

  if (memo && getUtf8ByteLength(memo) > MAX_MEMO_TEXT_BYTES) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title={messages.invalidMemoTitle}
        titleClassName="loom-qr-error-title"
        message={interpolate(messages.invalidMemoMessage, { max: MAX_MEMO_TEXT_BYTES })}
        messageClassName="loom-qr-error-message"
      />
    );
  }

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
    params.set('memo_type', 'MEMO_TEXT');
  }

  const uri = `web+stellar:pay?${params.toString()}`;

  return (
    <div className={`loom-qr-request ${className}`.trim()} data-sep0007-uri={uri}>
      <div className="loom-qr-container">
        <QRCodeSVG
          value={uri}
          size={size}
          level="M"
          includeMargin={true}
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
            <div className="loom-qr-memo-value">{sanitizeDisplayText(memo)}</div>
          </>
        )}
      </div>
    </div>
  );
}
