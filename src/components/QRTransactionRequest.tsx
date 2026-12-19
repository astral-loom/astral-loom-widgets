import React from 'react';
import { xdr } from '@stellar/stellar-sdk';
import { QRCodeSVG } from 'qrcode.react';
import { CopyButton } from '../primitives';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import './QRTransactionRequest.css';

export interface QRTransactionRequestProps {
  xdr: string;
  network?: NetworkName;
  callback?: string;
  msg?: string;
  originDomain?: string;
  size?: number;
  className?: string;
}

const MAX_QR_URI_LENGTH = 2200;

export function QRTransactionRequest({
  xdr: transactionXdr,
  network = 'testnet',
  callback,
  msg,
  originDomain,
  size = 220,
  className = '',
}: QRTransactionRequestProps): React.ReactElement {
  let valid = false;
  try {
    if (typeof transactionXdr === 'string' && transactionXdr.trim()) {
      xdr.TransactionEnvelope.fromXDR(transactionXdr.trim(), 'base64');
      valid = true;
    }
  } catch {
    valid = false;
  }

  if (!valid)
    return (
      <div role="alert" className={`loom-qr-tx loom-qr-tx--error ${className}`.trim()}>
        Invalid transaction XDR. Provide a valid base64-encoded Stellar transaction envelope.
      </div>
    );

  const params = new URLSearchParams();
  params.set('xdr', transactionXdr.trim());
  if (network !== 'mainnet')
    params.set('network_passphrase', NETWORK_PRESETS[network].networkPassphrase);
  if (callback) params.set('callback', callback);
  if (msg) params.set('msg', msg);
  if (originDomain) params.set('origin_domain', originDomain);
  const uri = `web+stellar:tx?${params.toString()}`;
  const oversized = uri.length > MAX_QR_URI_LENGTH;

  return (
    <section
      className={`loom-qr-tx ${className}`.trim()}
      aria-label="Stellar transaction signing request"
    >
      {oversized ? (
        <div role="status" className="loom-qr-tx-fallback">
          <strong>Transaction is too large for a reliable QR code.</strong>
          <p>Copy the SEP-0007 URI or open it directly in a compatible Stellar wallet.</p>
          <CopyButton value={uri} label="Copy URI" ariaLabel="Copy transaction signing URI" />
          <a href={uri} className="loom-qr-tx-deep-link">
            Open wallet deep link
          </a>
        </div>
      ) : (
        <>
          <div className="loom-qr-tx-code">
            <QRCodeSVG
              value={uri}
              size={size}
              level="L"
              includeMargin
              title="Stellar transaction signing QR code"
            />
          </div>
          <p className="loom-qr-tx-caption">
            Scan with a SEP-0007 compatible Stellar wallet to review and sign this transaction.
          </p>
          <CopyButton value={uri} label="Copy URI" ariaLabel="Copy transaction signing URI" />
        </>
      )}
    </section>
  );
}
