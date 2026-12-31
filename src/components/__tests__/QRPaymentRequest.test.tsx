import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { QRPaymentRequest } from '../QRPaymentRequest';
import { NETWORK_PRESETS } from '../../network';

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

  describe('SEP-0007 memo types, msg, originDomain, and networkPassphrase (#105)', () => {
    const validHexHash = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
    const validBase64Hash = Buffer.alloc(32, 7).toString('base64');

    it('generates valid URIs for MEMO_ID, MEMO_HASH (hex & base64), and MEMO_RETURN', () => {
      const { container: c1 } = render(
        <QRPaymentRequest destination={validDest} memo="18446744073709551615" memoType="MEMO_ID" />,
      );
      const uri1 = c1.querySelector('.loom-qr-request')?.getAttribute('data-sep0007-uri') ?? '';
      expect(uri1).toContain('memo=18446744073709551615');
      expect(uri1).toContain('memo_type=MEMO_ID');
      cleanup();

      const { container: c2 } = render(
        <QRPaymentRequest destination={validDest} memo={validHexHash} memoType="MEMO_HASH" />,
      );
      const uri2 = c2.querySelector('.loom-qr-request')?.getAttribute('data-sep0007-uri') ?? '';
      expect(uri2).toContain(`memo=${validHexHash}`);
      expect(uri2).toContain('memo_type=MEMO_HASH');
      cleanup();

      const { container: c3 } = render(
        <QRPaymentRequest destination={validDest} memo={validBase64Hash} memoType="MEMO_RETURN" />,
      );
      const uri3 = c3.querySelector('.loom-qr-request')?.getAttribute('data-sep0007-uri') ?? '';
      expect(uri3).toContain(`memo=${encodeURIComponent(validBase64Hash)}`);
      expect(uri3).toContain('memo_type=MEMO_RETURN');
    });

    it('renders role="alert" for invalid MEMO_ID, MEMO_HASH, MEMO_RETURN, msg, and originDomain', () => {
      for (const badId of ['-1', 'abc', '18446744073709551616']) {
        render(<QRPaymentRequest destination={validDest} memo={badId} memoType="MEMO_ID" />);
        expect(screen.getByRole('alert').textContent).toContain('MEMO_ID');
        cleanup();
      }

      render(<QRPaymentRequest destination={validDest} memo="not-a-hash" memoType="MEMO_HASH" />);
      expect(screen.getByRole('alert').textContent).toContain('MEMO_HASH');
      cleanup();

      render(<QRPaymentRequest destination={validDest} memo="abcd" memoType="MEMO_RETURN" />);
      expect(screen.getByRole('alert').textContent).toContain('MEMO_RETURN');
      cleanup();

      render(<QRPaymentRequest destination={validDest} msg={'x'.repeat(301)} />);
      expect(screen.getByRole('alert').textContent).toContain('300');
      cleanup();

      render(<QRPaymentRequest destination={validDest} originDomain="https://evil.example/path" />);
      expect(screen.getByRole('alert').textContent).toContain('origin domain');
    });

    it('includes msg, origin_domain, and network_passphrase for non-mainnet networks', () => {
      const { container: testnetView } = render(
        <QRPaymentRequest
          destination={validDest}
          msg="Coffee payment"
          originDomain="pay.stellar.org"
          network="testnet"
        />,
      );
      const testnetUri =
        testnetView.querySelector('.loom-qr-request')?.getAttribute('data-sep0007-uri') ?? '';
      const testnetParams = new URLSearchParams(testnetUri.split('?')[1]);
      expect(testnetParams.get('msg')).toBe('Coffee payment');
      expect(testnetParams.get('origin_domain')).toBe('pay.stellar.org');
      expect(testnetParams.get('network_passphrase')).toBe(
        NETWORK_PRESETS.testnet.networkPassphrase,
      );
      cleanup();

      const { container: mainnetView } = render(
        <QRPaymentRequest destination={validDest} network="mainnet" />,
      );
      const mainnetUri =
        mainnetView.querySelector('.loom-qr-request')?.getAttribute('data-sep0007-uri') ?? '';
      expect(mainnetUri).not.toContain('network_passphrase');
    });
  });

  describe('Copy URI, SVG download, wallet link, and logo slot (#104)', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('copies the exact SEP-0007 URI with aria-live feedback and cleans up timers on unmount', async () => {
      vi.useFakeTimers();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });

      const { container, unmount } = render(
        <QRPaymentRequest destination={validDest} amount="10" showCopyUri />,
      );
      const expectedUri =
        container.querySelector('.loom-qr-request')?.getAttribute('data-sep0007-uri') ?? '';

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Copy payment URI' }));
      });
      expect(writeText).toHaveBeenCalledWith(expectedUri);
      expect(screen.getByRole('status').textContent).toContain('Payment URI copied');

      unmount();
      // Advancing timers after unmount must not trigger state updates or warnings
      act(() => {
        vi.advanceTimersByTime(5000);
      });
    });

    it('downloads SVG with clean filename and revokes object URL, and renders wallet link', async () => {
      const capturedBlobs: Blob[] = [];
      const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
        capturedBlobs.push(obj as Blob);
        return 'blob:qr-svg';
      });
      const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      let downloadedName = '';
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        downloadedName = this.download;
      });

      const { container } = render(
        <QRPaymentRequest destination={validDest} amount="5" showDownload showOpenWalletLink />,
      );
      const expectedUri =
        container.querySelector('.loom-qr-request')?.getAttribute('data-sep0007-uri') ?? '';

      const link = screen.getByRole('link', { name: 'Open in Wallet' });
      expect(link.getAttribute('href')).toBe(expectedUri);

      fireEvent.click(screen.getByRole('button', { name: 'Download SVG' }));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:qr-svg');
      expect(downloadedName).toMatch(/^stellar-payment-[A-Z0-9]+\.svg$/);
      expect(await capturedBlobs[0].text()).toContain('<svg');
    });

    it('upgrades error correction to H for valid logoUrl and rejects unsafe schemes', () => {
      const { container: validView } = render(
        <QRPaymentRequest destination={validDest} logoUrl="https://example.com/logo.png" />,
      );
      expect(validView.querySelector('.loom-qr-request')?.getAttribute('data-qr-level')).toBe('H');
      expect(validView.querySelector('svg image')).not.toBeNull();
      cleanup();

      for (const unsafeUrl of [
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'data:image/svg+xml;base64,PHN2Zz4=',
      ]) {
        const { container } = render(
          <QRPaymentRequest destination={validDest} logoUrl={unsafeUrl} />,
        );
        expect(container.querySelector('.loom-qr-request')?.getAttribute('data-qr-level')).toBe(
          'M',
        );
        expect(container.querySelector('svg image')).toBeNull();
        cleanup();
      }
    });
  });
});
