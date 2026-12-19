import React, { useEffect, useId, useRef, useState } from 'react';
import './WalletModal.css';

export interface WalletModalAdapter {
  isConnected?: () => Promise<boolean> | boolean;
  connect: () => Promise<string | { publicKey?: string; address?: string }>;
}
export interface WalletOption {
  id: string;
  name: string;
  adapter: WalletModalAdapter;
  installUrl?: string;
  icon?: React.ReactNode;
}
export interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: WalletOption[];
  onConnect: (walletId: string, publicKey: string) => void | Promise<void>;
  title?: string;
  className?: string;
}
export function WalletModal({
  isOpen,
  onClose,
  wallets,
  onConnect,
  title = 'Connect a wallet',
  className = '',
}: WalletModalProps): React.ReactElement | null {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [connecting, setConnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab' && dialog) {
        const items = Array.from(
          dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]'),
        );
        if (!items.length) {
          event.preventDefault();
          dialog.focus();
          return;
        }
        const first = items[0],
          last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    void Promise.all(
      wallets.map(async (wallet) => {
        try {
          const value = await wallet.adapter.isConnected?.();
          setConnected((prev) => ({ ...prev, [wallet.id]: Boolean(value) }));
        } catch {
          setConnected((prev) => ({ ...prev, [wallet.id]: false }));
        }
      }),
    );
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus.current?.focus();
    };
  }, [isOpen, onClose, wallets]);

  if (!isOpen) return null;
  const connect = async (wallet: WalletOption) => {
    if (connecting) return;
    setConnecting(wallet.id);
    setError(null);
    try {
      const result = await wallet.adapter.connect();
      const key = typeof result === 'string' ? result : (result.publicKey ?? result.address);
      if (!key) throw new Error('The wallet did not return a public key.');
      await onConnect(wallet.id, key);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to connect wallet.');
    } finally {
      setConnecting(null);
    }
  };
  return (
    <div
      className="loom-wallet-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`loom-wallet-modal ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="loom-wallet-modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close wallet selector">
            ×
          </button>
        </div>
        {error && (
          <div role="alert" className="loom-wallet-modal-error">
            {error}
          </div>
        )}
        <ul className="loom-wallet-modal-list">
          {wallets.map((wallet) => (
            <li key={wallet.id}>
              <div className="loom-wallet-modal-info">
                {wallet.icon}
                <span>{wallet.name}</span>
                <span className="loom-wallet-modal-status">
                  {connected[wallet.id]
                    ? 'Installed'
                    : wallet.installUrl
                      ? 'Not installed'
                      : 'Available'}
                </span>
              </div>
              {wallet.installUrl && !connected[wallet.id] ? (
                <a href={wallet.installUrl} target="_blank" rel="noopener noreferrer">
                  Install
                </a>
              ) : (
                <button
                  type="button"
                  disabled={connecting !== null}
                  onClick={() => void connect(wallet)}
                >
                  {connecting === wallet.id ? 'Connecting…' : 'Connect'}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
