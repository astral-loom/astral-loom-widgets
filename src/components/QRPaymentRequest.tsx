import React from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { QRCodeSVG } from 'qrcode.react';
import { isPositiveStellarAmount } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
import { EmptyState, TruncatedKey } from '../primitives';
import './QRPaymentRequest.css';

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

/**
 * A positive amount with at most seven decimals that fits in an int64 stroop
 * count, checked with BigInt so `0.0000001` and `922337203685.4775807` are
 * judged exactly rather than after a float conversion.
 */
function isValidAmount(amount: string): boolean {
  if (!/^\d+(\.\d{1,7})?$/.test(amount.trim())) return false;
  return isPositiveStellarAmount(amount);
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
  if (!StrKey.isValidEd25519PublicKey(destination)) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title="Invalid Stellar address"
        titleClassName="loom-qr-error-title"
        message="The destination must be a valid Stellar public key: 56 characters starting with G, with a valid checksum."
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
        title="Invalid asset issuer"
        titleClassName="loom-qr-error-title"
        message={
          <>
            Non-native SEP-0007 asset requests ({normalizedAsset}) require a valid Stellar{' '}
            <code>assetIssuer</code> public key.
          </>
        }
        messageClassName="loom-qr-error-message"
      />
    );
  }

  if (amount !== undefined && amount !== '' && !isValidAmount(amount)) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title="Invalid amount"
        titleClassName="loom-qr-error-title"
        message="Amount must be a positive number with at most 7 decimal places, no larger than 922337203685.4775807."
        messageClassName="loom-qr-error-message"
      />
    );
  }

  if (memo && getUtf8ByteLength(memo) > MAX_MEMO_TEXT_BYTES) {
    return (
      <EmptyState
        variant="error"
        className={`loom-qr-request loom-qr-request--error ${className}`.trim()}
        title="Invalid memo"
        titleClassName="loom-qr-error-title"
        message={`Stellar text memos cannot exceed ${MAX_MEMO_TEXT_BYTES} UTF-8 bytes.`}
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
          title={`Stellar payment request to ${destination}`}
        />
      </div>

      <div className="loom-qr-details">
        {amount && (
          <div className="loom-qr-amount">
            {amount.trim()} {sanitizeDisplayText(normalizedAsset, 12)}
          </div>
        )}
        <div className="loom-qr-dest-label">Destination</div>
        <TruncatedKey
          as="div"
          value={destination}
          startChars={6}
          endChars={6}
          className="loom-qr-dest-value"
        />
        {memo && (
          <>
            <div className="loom-qr-memo-label">Memo</div>
            <div className="loom-qr-memo-value">{sanitizeDisplayText(memo)}</div>
          </>
        )}
      </div>
    </div>
  );
}
