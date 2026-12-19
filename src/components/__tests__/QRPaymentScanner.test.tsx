import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { QRPaymentScanner, parseSep0007Uri } from '../QRPaymentScanner';

const validDest = Keypair.random().publicKey();
const validIssuer = Keypair.random().publicKey();
const validXdr = btoa('stellar-tx-envelope-bytes');

function createMockStream() {
  const track = {
    stop: vi.fn(),
    kind: 'video',
  };
  const stream =
    typeof MediaStream !== 'undefined' ? new MediaStream() : ({} as MediaStream);
  Object.defineProperty(stream, 'getTracks', {
    value: () => [track],
    configurable: true,
  });
  return { stream, track };
}

describe('parseSep0007Uri', () => {
  it('parses a valid web+stellar:pay URI for native XLM with MEMO_TEXT', () => {
    const uri = `web+stellar:pay?destination=${validDest}&amount=25.5&memo=Order+42&memo_type=MEMO_TEXT`;
    const result = parseSep0007Uri(uri);
    expect(result.ok).toBe(true);
    if (result.ok && result.value.operation === 'pay') {
      expect(result.value.destination).toBe(validDest);
      expect(result.value.amount).toBe('25.5');
      expect(result.value.assetCode).toBe('XLM');
      expect(result.value.assetIssuer).toBeUndefined();
      expect(result.value.memo).toBe('Order 42');
      expect(result.value.memoType).toBe('MEMO_TEXT');
    }
  });

  it('parses a valid non-native asset payment URI and MEMO_ID', () => {
    const uri = `web+stellar:pay?destination=${validDest}&amount=100&asset_code=USDC&asset_issuer=${validIssuer}&memo=123456&memo_type=MEMO_ID`;
    const result = parseSep0007Uri(uri);
    expect(result.ok).toBe(true);
    if (result.ok && result.value.operation === 'pay') {
      expect(result.value.assetCode).toBe('USDC');
      expect(result.value.assetIssuer).toBe(validIssuer);
      expect(result.value.memo).toBe('123456');
      expect(result.value.memoType).toBe('MEMO_ID');
    }
  });

  it('parses a valid web+stellar:tx URI', () => {
    const uri = `web+stellar:tx?xdr=${encodeURIComponent(validXdr)}&msg=Sign+this`;
    const result = parseSep0007Uri(uri);
    expect(result.ok).toBe(true);
    if (result.ok && result.value.operation === 'tx') {
      expect(result.value.xdr).toBe(validXdr);
      expect(result.value.msg).toBe('Sign this');
    }
  });

  it('rejects invalid schemes, destinations, amounts, assets, memos, and xdr', () => {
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
      parseSep0007Uri(`web+stellar:pay?destination=${validDest}&memo=${'a'.repeat(29)}`).ok,
    ).toBe(false);
    expect(
      parseSep0007Uri(`web+stellar:pay?destination=${validDest}&memo=abc&memo_type=MEMO_ID`).ok,
    ).toBe(false);
    expect(parseSep0007Uri('web+stellar:tx?xdr=not_base64!').ok).toBe(false);
  });
});

describe('QRPaymentScanner', () => {
  const originalMediaDevices = navigator.mediaDevices;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: originalMediaDevices,
      configurable: true,
    });
  });

  it('falls back to Paste URI mode when camera/BarcodeDetector is unavailable and parses valid URI', () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: undefined,
      configurable: true,
    });

    const onScan = vi.fn();
    const onError = vi.fn();

    render(<QRPaymentScanner onScan={onScan} onError={onError} />);

    const cameraTab = screen.getByRole('tab', { name: 'Camera' });
    expect((cameraTab as HTMLButtonElement).disabled).toBe(true);

    const input = screen.getByLabelText('SEP-0007 URI');
    const uri = `web+stellar:pay?destination=${validDest}&amount=12.5`;
    fireEvent.change(input, { target: { value: uri } });
    fireEvent.click(screen.getByRole('button', { name: 'Parse URI' }));

    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'pay',
        destination: validDest,
        amount: '12.5',
        assetCode: 'XLM',
      }),
    );
    expect(onError).not.toHaveBeenCalled();
    expect(screen.getByText('12.5 XLM')).toBeTruthy();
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

  it('supports QR image upload with a pluggable decoder', async () => {
    const onScan = vi.fn();
    const decoder = vi.fn(async () => `web+stellar:pay?destination=${validDest}&amount=5`);

    render(<QRPaymentScanner onScan={onScan} decoder={decoder} defaultMode="upload" />);

    const file = new File(['fake-png'], 'qr.png', { type: 'image/png' });
    const fileInput = screen.getByLabelText('Upload a QR code image');
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(onScan).toHaveBeenCalledTimes(1);
    });
    expect(decoder).toHaveBeenCalledWith(file);
  });

  it('stops active MediaStream tracks cleanly on pause and on unmount', async () => {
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

    // Start again and unmount -> must stop tracks on unmount
    fireEvent.click(screen.getByRole('button', { name: 'Start Camera' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Pause Camera' })).toBeTruthy();
    });

    unmount();
    expect(track.stop).toHaveBeenCalledTimes(2);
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
      <QRPaymentScanner
        onScan={onScan}
        onError={onError}
        decoder={decoder}
        defaultMode="camera"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start Camera' }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('alert').textContent).toContain('Camera permission was denied');
    expect(screen.getByLabelText('SEP-0007 URI')).toBeTruthy();
  });
});
