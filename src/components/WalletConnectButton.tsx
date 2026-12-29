import React, { useCallback, useEffect, useRef, useState } from 'react';
import { truncateKey } from '../primitives';
import './WalletConnectButton.css';

export interface WalletAdapter {
  /** Prompt the wallet to connect; resolves with the connected public key */
  connect: () => Promise<string>;
  /** Read the currently connected public key without prompting (null if none) */
  getPublicKey: () => Promise<string | null>;
  /** Optional wallet-side disconnect */
  disconnect?: () => void | Promise<void>;
}

export interface WalletConnectButtonProps {
  /** Wallet adapter (Freighter, xBull, Albedo wrappers, etc.) */
  adapter: WalletAdapter;
  /** Called with the public key after a successful connect (or restored session) */
  onConnect?: (publicKey: string) => void;
  /** Called after the user disconnects */
  onDisconnect?: () => void;
  /** Called with any error thrown by the adapter */
  onError?: (error: Error) => void;
  /** Optional extra CSS class */
  className?: string;
}

const COPIED_RESET_MS = 1800;

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(typeof err === 'string' ? err : 'Wallet error');
}

export function WalletConnectButton({
  adapter,
  onConnect,
  onDisconnect,
  onError,
  className = '',
}: WalletConnectButtonProps): React.ReactElement {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true); // true during the initial getPublicKey() check
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const mountedRef = useRef(true);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacksRef = useRef({ onConnect, onDisconnect, onError });
  callbacksRef.current = { onConnect, onDisconnect, onError };

  const reportError = useCallback((err: unknown) => {
    const e = toError(err);
    if (!mountedRef.current) return;
    setError(e.message);
    callbacksRef.current.onError?.(e);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Initial check for an already-authorised wallet
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPublicKey(null);
    adapter
      .getPublicKey()
      .then((key) => {
        if (cancelled) return;
        if (key) {
          setPublicKey(key);
          callbacksRef.current.onConnect?.(key);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) reportError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adapter, reportError]);

  const handleConnect = async () => {
    setLoading(true);
    setError(null);
    try {
      const key = await adapter.connect();
      if (!mountedRef.current) return;
      setPublicKey(key);
      callbacksRef.current.onConnect?.(key);
    } catch (err) {
      reportError(err);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    try {
      await adapter.disconnect?.();
    } catch (err) {
      reportError(err);
      return;
    }
    if (!mountedRef.current) return;
    setPublicKey(null);
    setCopied(false);
    callbacksRef.current.onDisconnect?.();
  };

  const handleCopy = async () => {
    if (!publicKey) return;
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('Clipboard is not available');
      }
      await navigator.clipboard.writeText(publicKey);
      if (!mountedRef.current) return;
      setCopied(true);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) setCopied(false);
      }, COPIED_RESET_MS);
    } catch (err) {
      reportError(err instanceof Error ? new Error(`Copy failed: ${err.message}`) : err);
    }
  };

  return (
    <div className={`loom-wallet ${className}`.trim()}>
      {publicKey ? (
        <div className="loom-wallet-connected">
          <span className="loom-wallet-key" title={publicKey}>
            {truncateKey(publicKey, 4, 4)}
          </span>
          <button
            type="button"
            className="loom-wallet-btn loom-wallet-btn-secondary"
            onClick={() => void handleCopy()}
            aria-label="Copy public key to clipboard"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
          <button
            type="button"
            className="loom-wallet-btn loom-wallet-btn-secondary"
            onClick={() => void handleDisconnect()}
          >
            Disconnect
          </button>
          <span className="loom-wallet-sr-only" role="status" aria-live="polite">
            {copied ? 'Public key copied to clipboard.' : ''}
          </span>
        </div>
      ) : (
        <button
          type="button"
          className="loom-wallet-btn loom-wallet-btn-primary"
          onClick={() => void handleConnect()}
          disabled={loading}
          aria-busy={loading}
        >
          {loading ? 'Connecting…' : 'Connect Wallet'}
        </button>
      )}
      {error && (
        <div className="loom-wallet-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
