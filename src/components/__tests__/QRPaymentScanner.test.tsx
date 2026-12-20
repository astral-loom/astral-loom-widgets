import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { QRPaymentScanner, parseSep0007Uri } from '../QRPaymentScanner';

const validDest = Keypair.random().publicKey();
const validIssuer = Keypair.random().publicKey();
const validPubkey = Keypair.random().publicKey();
const validXdr = btoa('stellar-tx-envelope-bytes-for-testing-long-xdr-display');
const validHashBase64 = btoa('12345678901234567890123456789012');
const validHashHex = 'a'.repeat(64);

function createMockStream() {
  const track = {
    stop: vi.fn(),
    kind: 'video',
  };
  const stream = typeof MediaStream !== 'undefined' ? new MediaStream() : ({} as MediaStream);
  Object.defineProperty(stream, 'getTracks', {
    value: () => [track],
    configurable: true,
  });
  return { stream, track };
}

describe('parseSep0007Uri', () => {
  it('parses a valid web+stellar:pay URI for native XLM with MEMO_TEXT and optional fields', () => {
    const uri = `web+stellar:pay?destination=${validDest}&amount=25.5&asset_code=XLM&memo=Order+42&memo_type=MEMO_TEXT&msg=Thanks&callback=url%3Ahttps%3A%2F%2Fexample.com&network_passphrase=Test+SDF&origin_domain=example.com&signature=abc`;
    const result = parseSep0007Uri(uri);
    expect(result.ok).toBe(true);
    if (result.ok && result.value.operation === 'pay') {
      expect(result.value.destination).toBe(validDest);
      expect(result.value.amount).toBe('25.5');
      expect(result.value.assetCode).toBe('XLM');
      expect(result.value.assetIssuer).toBeUndefined();
      expect(result.value.memo).toBe('Order 42');
      expect(result.value.memoType).toBe('MEMO_TEXT');
      expect(result.value.msg).toBe('Thanks');
      expect(result.value.originDomain).toBe('example.com');
    }
  });

  it('parses a valid non-native asset payment URI and MEMO_ID / MEMO_HASH / MEMO_RETURN', () => {
    const uriId = `web+stellar:pay?destination=${validDest}&amount=100&asset_code=USDC&asset_issuer=${validIssuer}&memo=123456&memo_type=MEMO_ID`;
    const resId = parseSep0007Uri(uriId);
    expect(resId.ok).toBe(true);
    if (resId.ok && resId.value.operation === 'pay') {
      expect(resId.value.assetCode).toBe('USDC');
      expect(resId.value.assetIssuer).toBe(validIssuer);
      expect(resId.value.memo).toBe('123456');
      expect(resId.value.memoType).toBe('MEMO_ID');
    }

    const resHashHex = parseSep0007Uri(
      `web+stellar:pay?destination=${validDest}&memo=${validHashHex}&memo_type=MEMO_HASH`,
    );
    expect(resHashHex.ok).toBe(true);

    const resHashB64 = parseSep0007Uri(
      `web+stellar:pay?destination=${validDest}&memo=${encodeURIComponent(validHashBase64)}&memo_type=MEMO_RETURN`,
    );
    expect(resHashB64.ok).toBe(true);
  });

  it('parses a valid web+stellar:tx URI with optional pubkey', () => {
    const uri = `web+stellar:tx?xdr=${encodeURIComponent(validXdr)}&pubkey=${validPubkey}&msg=Sign+this`;
    const result = parseSep0007Uri(uri);
    expect(result.ok).toBe(true);
    if (result.ok && result.value.operation === 'tx') {
      expect(result.value.xdr).toBe(validXdr);
      expect(result.value.pubkey).toBe(validPubkey);
      expect(result.value.msg).toBe('Sign this');
    }
  });

  it('rejects empty URI, invalid schemes, destinations, amounts, assets, memos, and xdr', () => {
    expect(parseSep0007Uri('   ').ok).toBe(false);
    expect(parseSep0007Uri('https://example.com').ok).toBe(false);
    expect(parseSep0007Uri('web+stellar:pay?destination=BAD_KEY').ok).toBe(false);
    expect(parseSep0007Uri(`web+stellar:pay?destination=${validDest}&amount=-5`).ok).toBe(false);
    expect(parseSep0007Uri(`web+stellar:pay?destination=${validDest}&amount=1.12345678`).ok).toBe(
      false,
    );
    expect(parseSep0007Uri(`web+stellar:pay?destination=${validDest}&asset_code=USDC`).ok).toBe(
      false,
    );
    expect(
      parseSep0007Uri(
        `web+stellar:pay?destination=${validDest}&asset_code=TOOLONGASSETCODE&asset_issuer=${validIssuer}`,
      ).ok,
    ).toBe(false);
    expect(
      parseSep0007Uri(`web+stellar:pay?destination=${validDest}&memo=${'a'.repeat(29)}`).ok,
    ).toBe(false);
    expect(
      parseSep0007Uri(`web+stellar:pay?destination=${validDest}&memo_type=MEMO_INVALID`).ok,
    ).toBe(false);
    expect(parseSep0007Uri(`web+stellar:pay?destination=${validDest}&memo_type=MEMO_TEXT`).ok).toBe(
      false,
    );
    expect(
      parseSep0007Uri(`web+stellar:pay?destination=${validDest}&memo=abc&memo_type=MEMO_ID`).ok,
    ).toBe(false);
    expect(
      parseSep0007Uri(`web+stellar:pay?destination=${validDest}&memo=short&memo_type=MEMO_HASH`).ok,
    ).toBe(false);
    expect(parseSep0007Uri('web+stellar:tx').ok).toBe(false);
    expect(parseSep0007Uri('web+stellar:tx?xdr=not_base64!').ok).toBe(false);
    expect(
      parseSep0007Uri(`web+stellar:tx?xdr=${encodeURIComponent(validXdr)}&pubkey=INVALID`).ok,
    ).toBe(false);
  });
});

describe('QRPaymentScanner', () => {
  const originalMediaDevices = navigator.mediaDevices;
  const originalBarcodeDetector = (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
  const originalCreateImageBitmap = globalThis.createImageBitmap;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: originalMediaDevices,
      configurable: true,
    });
    (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = originalBarcodeDetector;
    globalThis.createImageBitmap = originalCreateImageBitmap;
  });

  it('falls back to Paste URI mode when camera/BarcodeDetector is unavailable, parses pay & tx URIs, and clears result', () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: undefined,
      configurable: true,
    });
    (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = undefined;

    const onScan = vi.fn();
    const onError = vi.fn();

    render(<QRPaymentScanner onScan={onScan} onError={onError} />);

    const cameraTab = screen.getByRole('tab', { name: 'Camera' });
    expect((cameraTab as HTMLButtonElement).disabled).toBe(true);

    const input = screen.getByLabelText('SEP-0007 URI');
    const payUri = `web+stellar:pay?destination=${validDest}&amount=12.5&memo=Hi`;
    fireEvent.change(input, { target: { value: payUri } });
    fireEvent.click(screen.getByRole('button', { name: 'Parse URI' }));

    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(screen.getByText('12.5 XLM')).toBeTruthy();
    expect(screen.getByText('Hi')).toBeTruthy();

    // Clear result
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByText('12.5 XLM')).toBeNull();

    // Parse tx URI
    fireEvent.change(input, {
      target: { value: `web+stellar:tx?xdr=${encodeURIComponent(validXdr)}` },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Parse URI' }));
    expect(screen.getByText('Transaction XDR')).toBeTruthy();

    // Switch to Upload QR tab (hint shown when no decoder/BarcodeDetector)
    fireEvent.click(screen.getByRole('tab', { name: 'Upload QR' }));
    expect(screen.getByText(/requires BarcodeDetector/i)).toBeTruthy();
  });

  it('reports validation errors without emitting onScan for invalid pasted URIs', () => {
    const onScan = vi.fn();
    const onError = vi.fn();

    render(<QRPaymentScanner onScan={onScan} onError={onError} defaultMode="paste" />);

    fireEvent.change(screen.getByLabelText('SEP-0007 URI'), {
      target: { value: 'web+stellar:pay?destination=INVALID' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Parse URI' }));

    expect(onScan).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('Invalid destination');
  });

  it('supports QR image upload with pluggable decoder and handles empty/error decode results', async () => {
    const onScan = vi.fn();
    const onError = vi.fn();
    const decoder = vi
      .fn()
      .mockResolvedValueOnce(`web+stellar:pay?destination=${validDest}&amount=5`)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('Corrupt image'));

    render(
      <QRPaymentScanner onScan={onScan} onError={onError} decoder={decoder} defaultMode="upload" />,
    );

    const file = new File(['fake-png'], 'qr.png', { type: 'image/png' });
    const fileInput = screen.getByLabelText('Upload a QR code image');

    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() => {
      expect(onScan).toHaveBeenCalledTimes(1);
    });

    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('No QR code was detected');
    });

    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Corrupt image');
    });
  });

  it('supports built-in BarcodeDetector for image upload and autoStart camera scan', async () => {
    const { stream, track } = createMockStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    const closeBitmap = vi.fn();
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({ close: closeBitmap });

    const detect = vi
      .fn()
      .mockResolvedValue([{ rawValue: `web+stellar:pay?destination=${validDest}&amount=7` }]);
    class MockBarcodeDetector {
      detect = detect;
    }
    (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = MockBarcodeDetector;

    const onScan = vi.fn();
    render(<QRPaymentScanner onScan={onScan} autoStart={true} stopOnScan={true} />);

    // autoStart camera scans and stops tracks on scan
    await waitFor(() => {
      expect(onScan).toHaveBeenCalledTimes(1);
    });
    expect(track.stop).toHaveBeenCalledTimes(1);

    // Switch to Upload QR and decode via built-in BarcodeDetector + createImageBitmap
    fireEvent.click(screen.getByRole('tab', { name: 'Upload QR' }));
    const file = new File(['png'], 'qr.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Upload a QR code image'), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(onScan).toHaveBeenCalledTimes(2);
    });
    expect(closeBitmap).toHaveBeenCalledTimes(1);
  });

  it('stops active MediaStream tracks cleanly on pause, tab switch, and unmount', async () => {
    const { stream, track } = createMockStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    const decoder = vi.fn(async () => null);
    const onScan = vi.fn();

    const { unmount } = render(
      <QRPaymentScanner onScan={onScan} decoder={decoder} defaultMode="camera" />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start Camera' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Pause Camera' })).toBeTruthy();
    });

    // Pause stops tracks
    fireEvent.click(screen.getByRole('button', { name: 'Pause Camera' }));
    expect(track.stop).toHaveBeenCalledTimes(1);

    // Start again and switch tab -> stops tracks
    fireEvent.click(screen.getByRole('button', { name: 'Start Camera' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Pause Camera' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Paste URI' }));
    expect(track.stop).toHaveBeenCalledTimes(2);

    // Switch back to Camera, start, and unmount -> stops tracks on unmount
    fireEvent.click(screen.getByRole('tab', { name: 'Camera' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start Camera' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Pause Camera' })).toBeTruthy();
    });

    unmount();
    expect(track.stop).toHaveBeenCalledTimes(3);
  });

  it('falls back gracefully to Paste URI mode when camera permission is denied', async () => {
    const permissionError = new Error('Permission denied');
    permissionError.name = 'NotAllowedError';
    const getUserMedia = vi.fn().mockRejectedValue(permissionError);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    const decoder = vi.fn(async () => null);
    const onScan = vi.fn();
    const onError = vi.fn();

    render(
      <QRPaymentScanner onScan={onScan} onError={onError} decoder={decoder} defaultMode="camera" />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start Camera' }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('alert').textContent).toContain('Camera permission was denied');
    expect(screen.getByLabelText('SEP-0007 URI')).toBeTruthy();
  });
});
