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

  it('validates edge amounts exactly (#167)', () => {
    for (const amount of ['0.0000001', '922337203685.4775807']) {
      const { container } = render(<QRPaymentRequest destination={validDest} amount={amount} />);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        container.querySelector('[data-sep0007-uri]')?.getAttribute('data-sep0007-uri'),
      ).toContain(`amount=${amount}`);
      cleanup();
    }
    for (const amount of ['0', '0.0000000', '922337203685.4775808', '1.00000001', '1e5']) {
      render(<QRPaymentRequest destination={validDest} amount={amount} />);
      expect(screen.getByRole('alert').textContent).toContain('Invalid amount');
      cleanup();
    }
  });

  it('strips BiDi spoofing from the displayed memo but encodes it unchanged (#166)', () => {
    const memo = 'pay\u202Eme';
    const { container } = render(<QRPaymentRequest destination={validDest} memo={memo} />);
    expect(container.querySelector('.loom-qr-memo-value')?.textContent).toBe('payme');
    expect(
      container.querySelector('[data-sep0007-uri]')?.getAttribute('data-sep0007-uri'),
    ).toContain(`memo=${encodeURIComponent(memo)}`);
  });
});
