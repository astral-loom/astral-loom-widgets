import React, { useEffect, useRef, useState } from 'react';
import './primitives.css';

export interface CopyButtonProps {
  /** Text value to copy to the clipboard */
  value: string;
  /** Visible text when idle (default: 'Copy') */
  label?: string;
  /** Visible text after a successful copy (default: 'Copied!') */
  copiedLabel?: string;
  /** Accessible live-region text after a successful copy */
  copySuccessStatus?: string;
  /** Accessible button label (default: 'Copy to clipboard') */
  ariaLabel?: string;
  /** Duration in ms before resetting copied state (default: 1800) */
  resetDelayMs?: number;
  /** Optional extra CSS class */
  className?: string;
  /** Disabled state */
  disabled?: boolean;
  /** Optional callback fired on successful copy */
  onCopied?: (value: string) => void;
}

export function CopyButton({
  value,
  label = 'Copy',
  copiedLabel = 'Copied!',
  copySuccessStatus = 'Copied to clipboard.',
  ariaLabel = 'Copy to clipboard',
  resetDelayMs = 1800,
  className = '',
  disabled = false,
  onCopied,
}: CopyButtonProps): React.ReactElement {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const handleCopy = async () => {
    if (disabled || !value) return;
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;

    try {
      await navigator.clipboard.writeText(value);
      if (!mountedRef.current) return;

      setCopied(true);
      onCopied?.(value);

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        if (mountedRef.current) {
          setCopied(false);
        }
        timerRef.current = null;
      }, resetDelayMs);
    } catch {
      // Clipboard write unavailable or denied
    }
  };

  const buttonClass = className ? className.trim() : 'loom-primitive-copy-btn';

  return (
    <>
      <button
        type="button"
        className={buttonClass}
        onClick={() => void handleCopy()}
        aria-label={ariaLabel}
        disabled={disabled || !value}
      >
        {copied ? copiedLabel : label}
      </button>
      <span className="loom-sr-only" role="status" aria-live="polite" aria-atomic="true">
        {copied ? copySuccessStatus : ''}
      </span>
    </>
  );
}
