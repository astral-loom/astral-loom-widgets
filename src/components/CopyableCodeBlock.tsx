import React, { useEffect, useMemo, useRef, useState } from 'react';
import './CopyableCodeBlock.css';

export type CopyableCodeLanguage = 'xdr' | 'json' | 'bash' | 'ts';

export interface CopyableCodeBlockProps {
  /** The code / snippet text to display (e.g. a base64 XDR blob or JSON). */
  code: string;
  /** Language hint shown in the toolbar and used for the region label. */
  language?: CopyableCodeLanguage;
  /** Optional title shown in the toolbar. */
  title?: string;
  /**
   * Maximum visible lines before the block collapses behind an
   * Expand/Collapse button. Omit to always show the full snippet.
   */
  maxLines?: number;
  /** Start with word wrap enabled (useful for long single-line XDR). */
  defaultWrap?: boolean;
  /** Optional extra CSS class. */
  className?: string;
}

const LANGUAGE_LABELS: Record<CopyableCodeLanguage, string> = {
  xdr: 'XDR',
  json: 'JSON',
  bash: 'Bash',
  ts: 'TypeScript',
};

/**
 * Themed viewer for XDR, JSON, and CLI snippets with a copy button,
 * word-wrap toggle, byte/character count, and optional line collapsing.
 */
export function CopyableCodeBlock({
  code,
  language = 'xdr',
  title,
  maxLines,
  defaultWrap = false,
  className = '',
}: CopyableCodeBlockProps): React.ReactElement {
  const [wrap, setWrap] = useState(defaultWrap);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear any pending "Copied" reset so no state update lands after unmount.
  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        clearTimeout(copyTimeoutRef.current);
        copyTimeoutRef.current = null;
      }
    };
  }, []);

  const lines = useMemo(() => code.split('\n'), [code]);
  const collapsible = maxLines !== undefined && maxLines > 0 && lines.length > maxLines;
  const visibleCode = collapsible && !expanded ? lines.slice(0, maxLines).join('\n') : code;
  const byteCount = useMemo(() => new TextEncoder().encode(code).length, [code]);
  const charCount = code.length;

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      return;
    }
    setCopied(true);
    if (copyTimeoutRef.current !== null) {
      clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = setTimeout(() => {
      copyTimeoutRef.current = null;
      setCopied(false);
    }, 2000);
  }

  const heading = title ?? LANGUAGE_LABELS[language];

  return (
    <figure className={`loom-code-block ${className}`.trim()}>
      <figcaption className="loom-code-block-toolbar">
        <span className="loom-code-block-title">{heading}</span>
        <span
          className="loom-code-block-badge"
          aria-label={`${byteCount} bytes, ${charCount} characters`}
        >
          {byteCount} B · {charCount} chars
        </span>
        <span className="loom-code-block-actions">
          <button
            type="button"
            className="loom-code-block-button"
            aria-pressed={wrap}
            onClick={() => setWrap((value) => !value)}
          >
            Wrap
          </button>
          {collapsible ? (
            <button
              type="button"
              className="loom-code-block-button"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? 'Collapse' : 'Expand'}
            </button>
          ) : null}
          <button type="button" className="loom-code-block-button" onClick={handleCopy}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        </span>
        <span className="loom-code-block-live" role="status" aria-live="polite">
          {copied ? 'Copied to clipboard' : ''}
        </span>
      </figcaption>
      <pre
        className={`loom-code-block-pre${wrap ? ' loom-code-block-pre-wrap' : ''}`}
        aria-label={`${heading} code`}
        tabIndex={0}
      >
        <code>{visibleCode}</code>
      </pre>
    </figure>
  );
}
