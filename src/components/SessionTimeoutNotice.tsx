import React, { useEffect, useRef, useState } from 'react';
import './SessionTimeoutNotice.css';

export interface SessionTimeoutNoticeProps {
  reason: 'expired' | 'account-switched' | 'disconnected';
  previousPublicKey?: string;
  currentPublicKey?: string;
  onReconnect: () => void | Promise<void>;
  onDismiss?: () => void;
  variant?: 'banner' | 'modal';
  className?: string;
}
const shortKey = (key?: string) =>
  key ? `${key.slice(0, 6)}…${key.slice(-6)}` : 'Unknown account';

export function SessionTimeoutNotice({
  reason,
  previousPublicKey,
  currentPublicKey,
  onReconnect,
  onDismiss,
  variant = 'banner',
  className = '',
}: SessionTimeoutNoticeProps): React.ReactElement {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (variant !== 'modal') return;
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    return () => previousFocus.current?.focus();
  }, [variant]);
  const copy =
    reason === 'account-switched'
      ? 'Your wallet account changed. Confirm the active account before continuing.'
      : reason === 'expired'
        ? 'Your wallet session has expired. Reconnect to continue securely.'
        : 'Your wallet is disconnected. Reconnect to continue.';
  const reconnect = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      await onReconnect();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to reconnect. Please try again.');
    } finally {
      setLoading(false);
    }
  };
  const content = (
    <>
      <div className="loom-session-copy">
        <strong>
          {reason === 'account-switched'
            ? 'Wallet account changed'
            : reason === 'expired'
              ? 'Session expired'
              : 'Wallet disconnected'}
        </strong>
        <p>{copy}</p>
        {reason === 'account-switched' && (
          <dl>
            <div>
              <dt>Previous account</dt>
              <dd>{shortKey(previousPublicKey)}</dd>
            </div>
            <div>
              <dt>Current account</dt>
              <dd>{shortKey(currentPublicKey)}</dd>
            </div>
          </dl>
        )}
      </div>
      {error && (
        <p role="alert" className="loom-session-error">
          {error}
        </p>
      )}
      <div className="loom-session-actions">
        <button type="button" onClick={() => void reconnect()} disabled={loading}>
          {loading ? 'Reconnecting…' : 'Reconnect wallet'}
        </button>
        {onDismiss && (
          <button
            type="button"
            className="loom-session-dismiss"
            onClick={onDismiss}
            disabled={loading}
          >
            Dismiss
          </button>
        )}
      </div>
    </>
  );
  return variant === 'modal' ? (
    <div className="loom-session-backdrop">
      <div
        ref={dialogRef}
        className={`loom-session-notice loom-session-modal ${className}`.trim()}
        role="alertdialog"
        aria-modal="true"
        aria-live="assertive"
        aria-labelledby="loom-session-title"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && onDismiss) onDismiss();
          if (event.key === 'Tab') {
            const controls =
              dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)');
            if (!controls?.length) return;
            if (event.shiftKey && document.activeElement === controls[0]) {
              event.preventDefault();
              controls[controls.length - 1]?.focus();
            } else if (
              !event.shiftKey &&
              document.activeElement === controls[controls.length - 1]
            ) {
              event.preventDefault();
              controls[0]?.focus();
            }
          }
        }}
      >
        <h2 id="loom-session-title">Wallet connection required</h2>
        {content}
      </div>
    </div>
  ) : (
    <section
      className={`loom-session-notice ${className}`.trim()}
      role="alert"
      aria-live="assertive"
    >
      {content}
    </section>
  );
}
