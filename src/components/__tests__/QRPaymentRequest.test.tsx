import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { QRPaymentRequest } from '../QRPaymentRequest';

const validDest = Keypair.random().publicKey();
const validIssuer = Keypair.random().publicKey();

describe('QRPaymentRequest', () => {
  afterEach(() => {
    cleanup();
  });

  it('generates a valid SEP-0007 URI with MEMO_TEXT for native XLM', () => {
    const { container } = render(
      <QRPaymentRequest destination={validDest} amount="25.5" memo="Order #42" />,
    );

    const root = container.querySelector('.loom-qr-request');
    const uri = root?.getAttribute('data-sep0007-uri') ?? '';
    expect(uri).toContain(`web+stellar:pay?destination=${validDest}`);
    expect(uri).toContain('amount=25.5');
    expect(uri).toContain('memo_type=MEMO_TEXT');
    expect(uri).not.toContain('asset_code=');
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('includes both asset_code and asset_issuer for non-native assets', () => {
    const { container } = render(
      <QRPaymentRequest
        destination={validDest}
        amount="100"
        assetCode="USDC"
        assetIssuer={validIssuer}
      />,
    );

    const uri = container.querySelector('.loom-qr-request')?.getAttribute('data-sep0007-uri') ?? '';
    expect(uri).toContain('asset_code=USDC');
    expect(uri).toContain(`asset_issuer=${validIssuer}`);
  });

  it('rejects non-native asset without a valid assetIssuer', () => {
    render(<QRPaymentRequest destination={validDest} amount="10" assetCode="USDC" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid asset issuer');
  });

  it('rejects invalid destination, invalid amount, and memos exceeding 28 bytes', () => {
    render(<QRPaymentRequest destination="BAD_KEY" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar address');

    cleanup();
    render(<QRPaymentRequest destination={validDest} amount="-5" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid amount');

    cleanup();
    render(<QRPaymentRequest destination={validDest} memo={'a'.repeat(29)} />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid memo');
  });
});
