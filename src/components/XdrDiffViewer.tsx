import React, { useId, useMemo } from 'react';
import { xdr } from '@stellar/stellar-sdk';
import './XdrDiffViewer.css';

/** JSON-safe value produced by normalizing a decoded XDR envelope. */
export type XdrDiffValue =
  string | number | boolean | null | XdrDiffValue[] | { [key: string]: XdrDiffValue };

export type XdrDiffKind = 'added' | 'removed' | 'changed' | 'unchanged';

export interface XdrDiffEntry {
  /** Exact field path, e.g. `tx.tx.fee` or `tx.tx.operations[0].body.payment.amount`. */
  path: string;
  kind: XdrDiffKind;
  /** Normalized value on the left; `undefined` when the field was added. */
  leftValue?: XdrDiffValue | undefined;
  /** Normalized value on the right; `undefined` when the field was removed. */
  rightValue?: XdrDiffValue | undefined;
}

export interface XdrDiffOptions {
  /**
   * Strip signature material (`signatures`, `signature`, `hint` keys at any
   * depth) before diffing, so an unsigned envelope can be verified against
   * its signed counterpart.
   */
  ignoreSignatures?: boolean;
}

export interface XdrDiffViewerProps {
  /** Base64-encoded transaction envelope XDR (left side). */
  leftXdr: string;
  /** Base64-encoded transaction envelope XDR (right side). */
  rightXdr: string;
  /** Column label for the left envelope. */
  leftLabel?: string;
  /** Column label for the right envelope. */
  rightLabel?: string;
  /** Ignore signature material when comparing (unsigned vs signed). */
  ignoreSignatures?: boolean;
  /** Hide unchanged rows, showing only added/removed/changed fields. */
  onlyChanges?: boolean;
  /** Optional extra CSS class. */
  className?: string;
}

const SIGNATURE_KEYS = new Set(['signatures', 'signature', 'hint']);

const KIND_SYMBOL: Record<XdrDiffKind, string> = {
  added: '+',
  removed: '-',
  changed: '~',
  unchanged: '=',
};

const KIND_LABEL: Record<XdrDiffKind, string> = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
  unchanged: 'Unchanged',
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Recursively convert a decoded XDR value into a plain JSON-safe structure.
 * SDK XDR objects expose a canonical `toJSON()` (snake_case field names,
 * StrKeys, int64/uint64 as decimal strings, bytes as hex); anything it
 * leaves behind — and any non-SDK shape — is normalized generically so
 * BigInt and byte values can never break rendering or serialization.
 */
function normalizeValue(value: unknown): XdrDiffValue {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return `${value.toString()}n`;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Uint8Array) return `0x${bytesToHex(value)}`;
  if (Array.isArray(value)) return value.map((item) => normalizeValue(item));
  if (isPlainRecord(value)) {
    const toJSON = value['toJSON'];
    if (typeof toJSON === 'function') {
      return normalizeValue((toJSON as () => unknown).call(value));
    }
    // Legacy js-xdr union shape: switch() names the arm, value() holds it.
    const switchFn = value['switch'];
    const valueFn = value['value'];
    if (typeof switchFn === 'function' && typeof valueFn === 'function') {
      const arm = (switchFn as () => unknown).call(value);
      const armName =
        isPlainRecord(arm) && typeof arm['name'] === 'string' ? arm['name'] : String(arm);
      const armValue = (valueFn as () => unknown).call(value);
      return armValue === undefined
        ? { type: armName }
        : { type: armName, value: normalizeValue(armValue) };
    }
    const attributes = value['_attributes'];
    const source: Record<string, unknown> = isPlainRecord(attributes) ? attributes : value;
    const normalized: { [key: string]: XdrDiffValue } = {};
    for (const key of Object.keys(source)) {
      const field = value[key];
      const fieldValue = typeof field === 'function' ? (field as () => unknown).call(value) : field;
      if (fieldValue !== undefined && typeof fieldValue !== 'function') {
        normalized[key] = normalizeValue(fieldValue);
      }
    }
    return normalized;
  }
  return String(value);
}

function stripSignatures(value: XdrDiffValue): XdrDiffValue {
  if (Array.isArray(value)) return value.map((item) => stripSignatures(item));
  if (isPlainRecord(value)) {
    const stripped: { [key: string]: XdrDiffValue } = {};
    for (const [key, fieldValue] of Object.entries(value)) {
      if (!SIGNATURE_KEYS.has(key.toLowerCase())) {
        stripped[key] = stripSignatures(fieldValue as XdrDiffValue);
      }
    }
    return stripped;
  }
  return value;
}

type DecodeResult = { value: XdrDiffValue; error: null } | { value: null; error: string };

function decodeEnvelope(xdrString: string, ignoreSignatures: boolean): DecodeResult {
  const compact = xdrString.replace(/\s+/g, '');
  if (compact === '') {
    return { value: null, error: 'XDR is empty.' };
  }
  try {
    const envelope = xdr.TransactionEnvelope.fromXDR(compact, 'base64');
    const normalized = normalizeValue(envelope);
    return {
      value: ignoreSignatures ? stripSignatures(normalized) : normalized,
      error: null,
    };
  } catch (err: unknown) {
    return {
      value: null,
      error: err instanceof Error ? err.message : 'Could not decode transaction envelope XDR.',
    };
  }
}

function joinKeyPath(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

/** Expand an added/removed subtree into one entry per leaf field. */
function expandSubtree(
  path: string,
  value: XdrDiffValue,
  kind: 'added' | 'removed',
  entries: XdrDiffEntry[],
): void {
  if (Array.isArray(value) && value.length > 0) {
    value.forEach((item, index) => expandSubtree(`${path}[${index}]`, item, kind, entries));
    return;
  }
  if (isPlainRecord(value) && Object.keys(value).length > 0) {
    for (const [key, fieldValue] of Object.entries(value)) {
      expandSubtree(joinKeyPath(path, key), fieldValue as XdrDiffValue, kind, entries);
    }
    return;
  }
  entries.push(
    kind === 'added' ? { path, kind, rightValue: value } : { path, kind, leftValue: value },
  );
}

function diffValues(
  path: string,
  left: XdrDiffValue,
  right: XdrDiffValue,
  entries: XdrDiffEntry[],
): void {
  if (Array.isArray(left) && Array.isArray(right)) {
    const length = Math.max(left.length, right.length);
    if (length === 0) {
      entries.push({ path, kind: 'unchanged', leftValue: left, rightValue: right });
      return;
    }
    for (let index = 0; index < length; index += 1) {
      const itemPath = `${path}[${index}]`;
      if (index >= left.length) {
        expandSubtree(itemPath, right[index] as XdrDiffValue, 'added', entries);
      } else if (index >= right.length) {
        expandSubtree(itemPath, left[index] as XdrDiffValue, 'removed', entries);
      } else {
        diffValues(itemPath, left[index] as XdrDiffValue, right[index] as XdrDiffValue, entries);
      }
    }
    return;
  }

  if (isPlainRecord(left) && isPlainRecord(right)) {
    const keys = Object.keys(left);
    for (const key of Object.keys(right)) {
      if (!Object.prototype.hasOwnProperty.call(left, key)) keys.push(key);
    }
    if (keys.length === 0) {
      entries.push({ path, kind: 'unchanged', leftValue: left, rightValue: right });
      return;
    }
    for (const key of keys) {
      const fieldPath = joinKeyPath(path, key);
      const inLeft = Object.prototype.hasOwnProperty.call(left, key);
      const inRight = Object.prototype.hasOwnProperty.call(right, key);
      if (!inLeft) {
        expandSubtree(fieldPath, right[key] as XdrDiffValue, 'added', entries);
      } else if (!inRight) {
        expandSubtree(fieldPath, left[key] as XdrDiffValue, 'removed', entries);
      } else {
        diffValues(fieldPath, left[key] as XdrDiffValue, right[key] as XdrDiffValue, entries);
      }
    }
    return;
  }

  entries.push({
    path,
    kind: left === right ? 'unchanged' : 'changed',
    leftValue: left,
    rightValue: right,
  });
}

function diffNormalized(left: XdrDiffValue, right: XdrDiffValue): XdrDiffEntry[] {
  const entries: XdrDiffEntry[] = [];
  diffValues('', left, right, entries);
  return entries;
}

/**
 * Compute the structural, path-level diff between two base64 transaction
 * envelope XDR strings. Values are normalized to a BigInt-safe JSON
 * structure first, so 64-bit fields (sequence numbers, amounts, memo ids)
 * compare at full precision.
 *
 * @throws if either side is not a valid transaction envelope.
 */
export function diffXdrEnvelopes(
  leftXdr: string,
  rightXdr: string,
  options: XdrDiffOptions = {},
): XdrDiffEntry[] {
  const ignoreSignatures = options.ignoreSignatures ?? false;
  const left = decodeEnvelope(leftXdr, ignoreSignatures);
  if (left.error !== null) throw new Error(`Invalid left XDR: ${left.error}`);
  const right = decodeEnvelope(rightXdr, ignoreSignatures);
  if (right.error !== null) throw new Error(`Invalid right XDR: ${right.error}`);
  return diffNormalized(left.value, right.value);
}

function formatValue(value: XdrDiffValue | undefined): string {
  if (value === undefined) return '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

export function XdrDiffViewer({
  leftXdr,
  rightXdr,
  leftLabel = 'Left',
  rightLabel = 'Right',
  ignoreSignatures = false,
  onlyChanges = false,
  className = '',
}: XdrDiffViewerProps): React.ReactElement {
  const headingId = useId();

  const { left, right, entries } = useMemo(() => {
    const decodedLeft = decodeEnvelope(leftXdr, ignoreSignatures);
    const decodedRight = decodeEnvelope(rightXdr, ignoreSignatures);
    const diff =
      decodedLeft.error === null && decodedRight.error === null
        ? diffNormalized(decodedLeft.value, decodedRight.value)
        : null;
    return { left: decodedLeft, right: decodedRight, entries: diff };
  }, [leftXdr, rightXdr, ignoreSignatures]);

  const counts = useMemo(() => {
    const tally: Record<XdrDiffKind, number> = {
      added: 0,
      removed: 0,
      changed: 0,
      unchanged: 0,
    };
    for (const entry of entries ?? []) tally[entry.kind] += 1;
    return tally;
  }, [entries]);

  const identical =
    entries !== null && counts.added === 0 && counts.removed === 0 && counts.changed === 0;
  const visibleEntries = (entries ?? []).filter(
    (entry) => !onlyChanges || entry.kind !== 'unchanged',
  );

  return (
    <section className={`loom-xdr-diff ${className}`.trim()} aria-labelledby={headingId}>
      <div className="loom-xdr-diff-header">
        <h3 id={headingId}>Envelope diff</h3>
        {entries !== null && !identical && (
          <p className="loom-xdr-diff-summary" role="status">
            {counts.changed} changed · {counts.added} added · {counts.removed} removed ·{' '}
            {counts.unchanged} unchanged
          </p>
        )}
      </div>

      {left.error !== null && (
        <div className="loom-xdr-diff-alert" role="alert">
          <strong>Invalid {leftLabel} XDR:</strong> {left.error}
        </div>
      )}
      {right.error !== null && (
        <div className="loom-xdr-diff-alert" role="alert">
          <strong>Invalid {rightLabel} XDR:</strong> {right.error}
        </div>
      )}

      {identical && (
        <p className="loom-xdr-diff-identical" role="status">
          Identical envelopes
          {ignoreSignatures && (
            <span className="loom-xdr-diff-identical-note"> (signatures ignored)</span>
          )}
        </p>
      )}

      {entries !== null && visibleEntries.length > 0 && (
        <div className="loom-xdr-diff-table-wrap">
          <table className="loom-xdr-diff-table">
            <caption className="loom-xdr-diff-sr-only">
              Structural diff of {leftLabel} and {rightLabel} transaction envelopes
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="loom-xdr-diff-sr-only">Change type</span>
                </th>
                <th scope="col">Field</th>
                <th scope="col">{leftLabel}</th>
                <th scope="col">{rightLabel}</th>
              </tr>
            </thead>
            <tbody>
              {visibleEntries.map((entry) => (
                <tr
                  key={`${entry.kind}:${entry.path}`}
                  className={`loom-xdr-diff-row loom-xdr-diff-row--${entry.kind}`}
                  data-diff-kind={entry.kind}
                >
                  <td className="loom-xdr-diff-symbol">
                    <span aria-hidden="true">{KIND_SYMBOL[entry.kind]}</span>
                    <span className="loom-xdr-diff-sr-only">{KIND_LABEL[entry.kind]}</span>
                  </td>
                  <th scope="row" className="loom-xdr-diff-path">
                    <code>{entry.path}</code>
                  </th>
                  <td className="loom-xdr-diff-value" title={formatValue(entry.leftValue)}>
                    {formatValue(entry.leftValue)}
                  </td>
                  <td className="loom-xdr-diff-value" title={formatValue(entry.rightValue)}>
                    {formatValue(entry.rightValue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
