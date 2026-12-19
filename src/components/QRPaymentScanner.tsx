import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { TruncatedKey } from '../primitives';
import './QRPaymentScanner.css';

export type Sep0007MemoType = 'MEMO_TEXT' | 'MEMO_ID' | 'MEMO_HASH' | 'MEMO_RETURN';

export interface Sep0007PayRequest {
  operation: 'pay';
  uri: string;
  destination: string;
  amount?: string;
  assetCode: string;
  assetIssuer?: string;
  memo?: string;
  memoType?: Sep0007MemoType;
  msg?: string;
  callback?: string;
  networkPassphrase?: string;
  originDomain?: string;
  signature?: string;
}

export interface Sep0007TxRequest {
  operation: 'tx';
  uri: string;
  xdr: string;
  msg?: string;
  callback?: string;
  networkPassphrase?: string;
  originDomain?: string;
  signature?: string;
  pubkey?: string;
}

export type ParsedSep0007Request = Sep0007PayRequest | Sep0007TxRequest;

export type Sep0007ParseResult =
  | { ok: true; value: ParsedSep0007Request }
  | { ok: false; error: string };

export type QRImageSource = HTMLVideoElement | ImageBitmap | HTMLImageElement | File | Blob;

export type QRDecoder = (source: QRImageSource) => Promise<string | null>;

export type ScannerMode = 'camera' | 'upload' | 'paste';

export interface QRPaymentScannerProps {
  /** Invoked when a valid SEP-0007 URI is scanned, uploaded, or pasted */
  onScan: (request: ParsedSep0007Request) => void;
  /** Invoked when camera access, decoding, or SEP-0007 validation fails */
  onError?: (message: string) => void;
  /** Optional pluggable QR decoder (used when BarcodeDetector is unavailable or to override it) */
  decoder?: QRDecoder;
  /** Automatically start the camera when mounted in camera mode (default: false) */
  autoStart?: boolean;
  /** Stop the camera stream automatically after a valid scan (default: true) */
  stopOnScan?: boolean;
  /** Initial input mode (defaults to 'camera' when supported, otherwise 'paste') */
  defaultMode?: ScannerMode;
  /** Optional extra CSS class */
  className?: string;
}

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<BarcodeDetectorResult[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

const MAX_MEMO_TEXT_BYTES = 28;
const MAX_UINT64 = 18446744073709551615n;
const ASSET_CODE_REGEX = /^[A-Za-z0-9]{1,12}$/;
const AMOUNT_REGEX = /^\d+(\.\d{1,7})?$/;
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;
const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const VALID_MEMO_TYPES: ReadonlySet<Sep0007MemoType> = new Set([
  'MEMO_TEXT',
  'MEMO_ID',
  'MEMO_HASH',
  'MEMO_RETURN',
]);

function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function isValidBase64(value: string): boolean {
  const normalized = value.trim();
  if (!normalized || normalized.length % 4 !== 0) return false;
  if (!BASE64_REGEX.test(normalized)) return false;
  try {
    atob(normalized);
    return true;
  } catch {
    return false;
  }
}

function isValidHashMemo(value: string): boolean {
  const trimmed = value.trim();
  if (HEX_64_REGEX.test(trimmed)) return true;
  if (!isValidBase64(trimmed)) return false;
  try {
    return atob(trimmed).length === 32;
  } catch {
    return false;
  }
}

function getBarcodeDetectorConstructor(): BarcodeDetectorConstructor | null {
  if (typeof globalThis === 'undefined') return null;
  const ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
  return typeof ctor === 'function' ? ctor : null;
}

function hasCameraSupport(customDecoder?: QRDecoder): boolean {
  if (typeof navigator === 'undefined') return false;
  const hasMediaDevices = typeof navigator.mediaDevices?.getUserMedia === 'function';
  if (!hasMediaDevices) return false;
  return Boolean(customDecoder || getBarcodeDetectorConstructor());
}

function hasImageDecoderSupport(customDecoder?: QRDecoder): boolean {
  return Boolean(customDecoder || getBarcodeDetectorConstructor());
}

/**
 * Parses and strictly validates a SEP-0007 URI (`web+stellar:pay` or `web+stellar:tx`).
 */
export function parseSep0007Uri(rawUri: string): Sep0007ParseResult {
  const trimmed = rawUri.trim();
  if (!trimmed) {
    return { ok: false, error: 'URI is empty. Expected a web+stellar:pay or web+stellar:tx URI.' };
  }

  const schemeMatch = /^web\+stellar:(pay|tx)(?:\?(.*))?$/i.exec(trimmed);
  if (!schemeMatch) {
    return {
      ok: false,
      error: 'Invalid SEP-0007 URI. Expected scheme web+stellar:pay or web+stellar:tx.',
    };
  }

  const operation = (schemeMatch[1] ?? 'pay').toLowerCase() as 'pay' | 'tx';
  const queryString = schemeMatch[2] ?? '';
  const params = new URLSearchParams(queryString);

  const msg = params.get('msg');
  const callback = params.get('callback');
  const networkPassphrase = params.get('network_passphrase');
  const originDomain = params.get('origin_domain');
  const signature = params.get('signature');

  const optionalCommon: {
    msg?: string;
    callback?: string;
    networkPassphrase?: string;
    originDomain?: string;
    signature?: string;
  } = {
    ...(msg !== null ? { msg } : {}),
    ...(callback !== null ? { callback } : {}),
    ...(networkPassphrase !== null ? { networkPassphrase } : {}),
    ...(originDomain !== null ? { originDomain } : {}),
    ...(signature !== null ? { signature } : {}),
  };

  if (operation === 'tx') {
    const xdr = params.get('xdr')?.trim() ?? '';
    if (!xdr) {
      return { ok: false, error: 'Missing required xdr parameter for web+stellar:tx URI.' };
    }
    if (!isValidBase64(xdr)) {
      return { ok: false, error: 'Invalid xdr parameter: must be valid base64.' };
    }

    const pubkey = params.get('pubkey')?.trim();
    if (pubkey && !StrKey.isValidEd25519PublicKey(pubkey)) {
      return { ok: false, error: 'Invalid pubkey parameter: must be a valid Stellar public key.' };
    }

    return {
      ok: true,
      value: {
        operation: 'tx',
        uri: trimmed,
        xdr,
        ...(pubkey ? { pubkey } : {}),
        ...optionalCommon,
      },
    };
  }

  // operation === 'pay'
  const destination = params.get('destination')?.trim() ?? '';
  if (!destination || !StrKey.isValidEd25519PublicKey(destination)) {
    return {
      ok: false,
      error: 'Invalid destination: must be a valid 56-character Stellar public key starting with G.',
    };
  }

  const rawAmount = params.get('amount');
  let amount: string | undefined;
  if (rawAmount !== null && rawAmount.trim() !== '') {
    const trimmedAmount = rawAmount.trim();
    if (!AMOUNT_REGEX.test(trimmedAmount) || Number(trimmedAmount) <= 0) {
      return {
        ok: false,
        error: 'Invalid amount: must be a positive number with at most 7 decimal places.',
      };
    }
    amount = trimmedAmount;
  }

  const rawAssetCode = params.get('asset_code')?.trim();
  const rawAssetIssuer = params.get('asset_issuer')?.trim();
  let assetCode = 'XLM';
  let assetIssuer: string | undefined;

  if (rawAssetCode || rawAssetIssuer) {
    const isNativeXlm = rawAssetCode?.toUpperCase() === 'XLM' && !rawAssetIssuer;
    if (!isNativeXlm) {
      if (!rawAssetCode || !ASSET_CODE_REGEX.test(rawAssetCode)) {
        return {
          ok: false,
          error: 'Invalid asset_code: must be 1 to 12 alphanumeric characters.',
        };
      }
      if (!rawAssetIssuer || !StrKey.isValidEd25519PublicKey(rawAssetIssuer)) {
        return {
          ok: false,
          error: 'Invalid asset_issuer: non-native assets require a valid Stellar public key.',
        };
      }
      assetCode = rawAssetCode;
      assetIssuer = rawAssetIssuer;
    }
  }

  const rawMemo = params.get('memo');
  const rawMemoType = params.get('memo_type')?.trim();
  let memo: string | undefined;
  let memoType: Sep0007MemoType | undefined;

  if (rawMemoType && !VALID_MEMO_TYPES.has(rawMemoType as Sep0007MemoType)) {
    return {
      ok: false,
      error: `Invalid memo_type "${rawMemoType}". Expected MEMO_TEXT, MEMO_ID, MEMO_HASH, or MEMO_RETURN.`,
    };
  }

  if (rawMemoType && (rawMemo === null || rawMemo === '')) {
    return {
      ok: false,
      error: 'Missing memo value when memo_type is specified.',
    };
  }

  if (rawMemo !== null && rawMemo !== '') {
    memoType = (rawMemoType as Sep0007MemoType | undefined) ?? 'MEMO_TEXT';
    memo = rawMemo;

    if (memoType === 'MEMO_TEXT' && getUtf8ByteLength(memo) > MAX_MEMO_TEXT_BYTES) {
      return {
        ok: false,
        error: `Invalid MEMO_TEXT: cannot exceed ${MAX_MEMO_TEXT_BYTES} UTF-8 bytes.`,
      };
    }

    if (memoType === 'MEMO_ID') {
      if (!/^\d+$/.test(memo) || BigInt(memo) > MAX_UINT64) {
        return {
          ok: false,
          error: 'Invalid MEMO_ID: must be an unsigned 64-bit integer.',
        };
      }
    }

    if ((memoType === 'MEMO_HASH' || memoType === 'MEMO_RETURN') && !isValidHashMemo(memo)) {
      return {
        ok: false,
        error: `Invalid ${memoType}: must be a 32-byte base64 string or 64-character hex string.`,
      };
    }
  }

  return {
    ok: true,
    value: {
      operation: 'pay',
      uri: trimmed,
      destination,
      ...(amount !== undefined ? { amount } : {}),
      assetCode,
      ...(assetIssuer !== undefined ? { assetIssuer } : {}),
      ...(memo !== undefined ? { memo } : {}),
      ...(memoType !== undefined ? { memoType } : {}),
      ...optionalCommon,
    },
  };
}

async function decodeWithBuiltInDetector(
  detector: BarcodeDetectorLike,
  source: QRImageSource,
): Promise<string | null> {
  if (source instanceof Blob) {
    if (typeof createImageBitmap !== 'function') {
      throw new Error('Image decoding is not supported in this browser.');
    }
    const bitmap = await createImageBitmap(source);
    try {
      const results = await detector.detect(bitmap);
      return results.find((r) => Boolean(r.rawValue))?.rawValue ?? null;
    } finally {
      bitmap.close?.();
    }
  }

  const results = await detector.detect(source);
  return results.find((r) => Boolean(r.rawValue))?.rawValue ?? null;
}

/**
 * SEP-0007 QR code scanner and URI parser widget with camera, image-upload, and paste fallback modes.
 */
export function QRPaymentScanner({
  onScan,
  onError,
  decoder,
  autoStart = false,
  stopOnScan = true,
  defaultMode,
  className = '',
}: QRPaymentScannerProps): React.ReactElement {
  const cameraSupported = hasCameraSupport(decoder);
  const imageDecoderSupported = hasImageDecoderSupport(decoder);

  const initialMode: ScannerMode =
    defaultMode ?? (cameraSupported ? 'camera' : 'paste');

  const [mode, setMode] = useState<ScannerMode>(initialMode);
  const [isScanning, setIsScanning] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [pastedUri, setPastedUri] = useState('');
  const [lastScanned, setLastScanned] = useState<ParsedSep0007Request | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const mountedRef = useRef(true);
  const startRequestIdRef = useRef(0);

  const pasteInputId = useId();
  const fileInputId = useId();
  const tabListId = useId();

  const reportError = useCallback(
    (message: string) => {
      setErrorMessage(message);
      setStatusMessage('');
      onError?.(message);
    },
    [onError],
  );

  const stopCamera = useCallback(() => {
    startRequestIdRef.current += 1;

    if (scanTimerRef.current !== null) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (mountedRef.current) {
      setIsScanning(false);
      setIsStarting(false);
    }
  }, []);

  const decodeSource = useCallback(
    async (source: QRImageSource): Promise<string | null> => {
      if (decoder) {
        return decoder(source);
      }

      const Ctor = getBarcodeDetectorConstructor();
      if (!Ctor) {
        throw new Error(
          'QR decoding is unavailable in this browser. Paste a web+stellar: URI or provide a custom decoder.',
        );
      }

      if (!detectorRef.current) {
        detectorRef.current = new Ctor({ formats: ['qr_code'] });
      }

      return decodeWithBuiltInDetector(detectorRef.current, source);
    },
    [decoder],
  );

  const handleDecodedUri = useCallback(
    (rawUri: string) => {
      const parsed = parseSep0007Uri(rawUri);
      if (!parsed.ok) {
        reportError(parsed.error);
        return false;
      }

      setErrorMessage(null);
      setLastScanned(parsed.value);
      setStatusMessage(
        parsed.value.operation === 'pay'
          ? 'Valid SEP-0007 payment request detected.'
          : 'Valid SEP-0007 transaction request detected.',
      );
      onScan(parsed.value);
      return true;
    },
    [onScan, reportError],
  );

  const scheduleNextFrame = useCallback(() => {
    if (!mountedRef.current || !streamRef.current) return;

    scanTimerRef.current = setTimeout(() => {
      void (async () => {
        if (!mountedRef.current || !streamRef.current || !videoRef.current) return;

        try {
          const rawValue = await decodeSource(videoRef.current);
          if (!mountedRef.current || !streamRef.current) return;

          if (rawValue) {
            const valid = handleDecodedUri(rawValue);
            if (valid && stopOnScan) {
              stopCamera();
              return;
            }
          }
        } catch (err) {
          if (!mountedRef.current) return;
          const message = err instanceof Error ? err.message : 'Failed to decode QR frame.';
          reportError(message);
          stopCamera();
          return;
        }

        if (mountedRef.current && streamRef.current) {
          scheduleNextFrame();
        }
      })();
    }, 200);
  }, [decodeSource, handleDecodedUri, reportError, stopCamera, stopOnScan]);

  const startCamera = useCallback(async () => {
    if (!cameraSupported) {
      reportError(
        'Camera scanning is not supported in this browser. Use image upload or paste a web+stellar: URI.',
      );
      setMode('paste');
      return;
    }

    stopCamera();
    const requestId = startRequestIdRef.current;
    setErrorMessage(null);
    setIsStarting(true);
    setStatusMessage('Requesting camera access...');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });

      if (!mountedRef.current || requestId !== startRequestIdRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        if (typeof videoRef.current.play === 'function') {
          await videoRef.current.play().catch(() => undefined);
        }
      }

      if (!mountedRef.current || requestId !== startRequestIdRef.current) {
        stopCamera();
        return;
      }

      setIsStarting(false);
      setIsScanning(true);
      setStatusMessage('Point your camera at a Stellar SEP-0007 QR code.');
      scheduleNextFrame();
    } catch (err) {
      if (!mountedRef.current || requestId !== startRequestIdRef.current) return;
      setIsStarting(false);
      setIsScanning(false);

      const errName = err instanceof Error ? err.name : '';
      const message =
        errName === 'NotAllowedError' || errName === 'PermissionDeniedError'
          ? 'Camera permission was denied. You can upload a QR image or paste a web+stellar: URI instead.'
          : err instanceof Error
            ? `Unable to access camera: ${err.message}`
            : 'Unable to access camera.';

      reportError(message);
      setMode('paste');
    }
  }, [cameraSupported, reportError, scheduleNextFrame, stopCamera]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (autoStart && mode === 'camera' && cameraSupported) {
      void startCamera();
    }
  }, [autoStart, cameraSupported, mode, startCamera]);

  const handleModeChange = (nextMode: ScannerMode) => {
    if (nextMode !== 'camera') {
      stopCamera();
    }
    setErrorMessage(null);
    setMode(nextMode);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage('Decoding QR code from image...');

    try {
      const rawValue = await decodeSource(file);
      if (!mountedRef.current) return;

      if (!rawValue) {
        reportError('No QR code was detected in the uploaded image.');
        return;
      }

      handleDecodedUri(rawValue);
    } catch (err) {
      if (!mountedRef.current) return;
      const message = err instanceof Error ? err.message : 'Failed to decode uploaded image.';
      reportError(message);
    } finally {
      event.target.value = '';
    }
  };

  const handlePasteSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handleDecodedUri(pastedUri);
  };

  return (
    <div
      className={`loom-qr-scanner ${className}`.trim()}
      aria-label="SEP-0007 QR Payment Scanner"
    >
      <div className="loom-qr-scanner-header">
        <h3 className="loom-qr-scanner-title">Scan Stellar Payment</h3>
        <div
          className="loom-qr-scanner-tabs"
          role="tablist"
          aria-label="Scanner input mode"
          id={tabListId}
        >
          <button
            type="button"
            role="tab"
            id={`${tabListId}-camera`}
            aria-selected={mode === 'camera'}
            aria-controls={`${tabListId}-panel-camera`}
            className={`loom-qr-scanner-tab ${mode === 'camera' ? 'loom-qr-scanner-tab--active' : ''}`.trim()}
            onClick={() => handleModeChange('camera')}
            disabled={!cameraSupported}
          >
            Camera
          </button>
          <button
            type="button"
            role="tab"
            id={`${tabListId}-upload`}
            aria-selected={mode === 'upload'}
            aria-controls={`${tabListId}-panel-upload`}
            className={`loom-qr-scanner-tab ${mode === 'upload' ? 'loom-qr-scanner-tab--active' : ''}`.trim()}
            onClick={() => handleModeChange('upload')}
          >
            Upload QR
          </button>
          <button
            type="button"
            role="tab"
            id={`${tabListId}-paste`}
            aria-selected={mode === 'paste'}
            aria-controls={`${tabListId}-panel-paste`}
            className={`loom-qr-scanner-tab ${mode === 'paste' ? 'loom-qr-scanner-tab--active' : ''}`.trim()}
            onClick={() => handleModeChange('paste')}
          >
            Paste URI
          </button>
        </div>
      </div>

      {mode === 'camera' && (
        <div
          role="tabpanel"
          id={`${tabListId}-panel-camera`}
          aria-labelledby={`${tabListId}-camera`}
          className="loom-qr-scanner-panel"
        >
          <div className="loom-qr-scanner-viewport">
            <video
              ref={videoRef}
              className="loom-qr-scanner-video"
              playsInline
              muted
              aria-label="Camera preview for QR code scanning"
            />
            {!isScanning && (
              <div className="loom-qr-scanner-overlay">
                <span>{isStarting ? 'Starting camera...' : 'Camera is paused'}</span>
              </div>
            )}
          </div>
          <div className="loom-qr-scanner-actions">
            {!isScanning ? (
              <button
                type="button"
                className="loom-qr-scanner-btn loom-qr-scanner-btn--primary"
                onClick={() => void startCamera()}
                disabled={isStarting}
              >
                {isStarting ? 'Starting...' : 'Start Camera'}
              </button>
            ) : (
              <button
                type="button"
                className="loom-qr-scanner-btn loom-qr-scanner-btn--secondary"
                onClick={stopCamera}
              >
                Pause Camera
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'upload' && (
        <div
          role="tabpanel"
          id={`${tabListId}-panel-upload`}
          aria-labelledby={`${tabListId}-upload`}
          className="loom-qr-scanner-panel"
        >
          <label htmlFor={fileInputId} className="loom-qr-scanner-label">
            Upload a QR code image
          </label>
          <input
            id={fileInputId}
            type="file"
            accept="image/*"
            className="loom-qr-scanner-file-input"
            onChange={(e) => void handleFileChange(e)}
            disabled={!imageDecoderSupported}
          />
          {!imageDecoderSupported && (
            <p className="loom-qr-scanner-hint">
              Image QR decoding requires BarcodeDetector or a custom decoder prop. Use the Paste URI
              tab instead.
            </p>
          )}
        </div>
      )}

      {mode === 'paste' && (
        <div
          role="tabpanel"
          id={`${tabListId}-panel-paste`}
          aria-labelledby={`${tabListId}-paste`}
          className="loom-qr-scanner-panel"
        >
          <form onSubmit={handlePasteSubmit} className="loom-qr-scanner-form">
            <label htmlFor={pasteInputId} className="loom-qr-scanner-label">
              SEP-0007 URI
            </label>
            <input
              id={pasteInputId}
              type="text"
              className="loom-qr-scanner-input"
              placeholder="web+stellar:pay?destination=G..."
              value={pastedUri}
              onChange={(e) => setPastedUri(e.target.value)}
            />
            <button
              type="submit"
              className="loom-qr-scanner-btn loom-qr-scanner-btn--primary"
            >
              Parse URI
            </button>
          </form>
        </div>
      )}

      {statusMessage && !errorMessage && (
        <div className="loom-qr-scanner-status" role="status" aria-live="polite">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div className="loom-qr-scanner-error" role="alert">
          {errorMessage}
        </div>
      )}

      {lastScanned && (
        <div className="loom-qr-scanner-result" aria-label="Last scanned SEP-0007 request">
          <div className="loom-qr-scanner-result-header">
            <span className="loom-qr-scanner-badge">
              {lastScanned.operation === 'pay' ? 'Payment Request' : 'Transaction XDR'}
            </span>
            <button
              type="button"
              className="loom-qr-scanner-clear"
              onClick={() => {
                setLastScanned(null);
                setStatusMessage('');
              }}
            >
              Clear
            </button>
          </div>
          {lastScanned.operation === 'pay' ? (
            <div className="loom-qr-scanner-details">
              {lastScanned.amount && (
                <div className="loom-qr-scanner-amount">
                  {lastScanned.amount} {lastScanned.assetCode}
                </div>
              )}
              <div className="loom-qr-scanner-field-label">Destination</div>
              <TruncatedKey
                as="div"
                value={lastScanned.destination}
                startChars={6}
                endChars={6}
                className="loom-qr-scanner-mono"
              />
              {lastScanned.memo && (
                <>
                  <div className="loom-qr-scanner-field-label">
                    Memo ({lastScanned.memoType})
                  </div>
                  <div className="loom-qr-scanner-mono">{lastScanned.memo}</div>
                </>
              )}
            </div>
          ) : (
            <div className="loom-qr-scanner-details">
              <div className="loom-qr-scanner-field-label">XDR Envelope</div>
              <div className="loom-qr-scanner-mono">
                {lastScanned.xdr.length > 36
                  ? `${lastScanned.xdr.slice(0, 18)}...${lastScanned.xdr.slice(-12)}`
                  : lastScanned.xdr}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
