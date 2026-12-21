import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { EmptyState, TruncatedKey } from '../primitives';
import { useSep0007Uri } from '../hooks/useSep0007Uri';
import './QRPaymentRequest.css';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';

export interface QRPaymentRequestProps {
  /**
   * The Stellar public key to receive the payment.
   * Must be a valid 56-character `G`-prefixed Ed25519 StrKey.
   */
  destination: string;
  /** Optional positive decimal amount to request */
  amount?: string | undefined;
  /** The asset code (default: XLM) */
  assetCode?: string | undefined;
  /** Required for non-native assets per SEP-0007 */
  assetIssuer?: string | undefined;
  /** Optional text memo (max 28 UTF-8 bytes) */
  memo?: string | undefined;
  /** Size of the QR code in pixels */
  size?: number;
  /** Optional extra CSS class */
  className?: string;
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
  const { uri, normalizedAsset, displayMemo, error } = useSep0007Uri({
    destination,
    amount,
    assetCode,
    assetIssuer,
    memo,
  });

  if (error || !uri) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title={error?.title ?? messages.invalidAddressTitle}
        titleClassName="loom-qr-error-title"
        message={error?.message ?? messages.invalidAddressMessage}
        messageClassName="loom-qr-error-message"
      />
    );
  }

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
            <div className="loom-qr-memo-value">{displayMemo}</div>
          </>
        )}
      </div>
    </div>
  );
}
