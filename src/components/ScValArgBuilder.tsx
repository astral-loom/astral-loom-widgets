import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Address, StrKey, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import './ScValArgBuilder.css';

/** Soroban argument types supported by {@link ScValArgBuilder}. */
export type ScValArgType =
  | 'address'
  | 'symbol'
  | 'string'
  | 'bool'
  | 'u32'
  | 'i32'
  | 'u64'
  | 'i64'
  | 'u128'
  | 'i128'
  | 'bytes'
  | 'vec'
  | 'void';

/**
 * One argument row: a type plus its raw (unquoted) text value.
 *
 * Values are entered exactly as they read — no JSON quoting. For example a
 * `string` row holds `hello`, an `i128` row holds `1000`, a `bytes` row
 * holds hex such as `deadbeef` (an optional `0x` prefix is allowed), a
 * `bool` row holds `true` or `false`, and a `void` row holds `''`.
 *
 * A `vec` row holds comma-separated typed entries, e.g.
 * `u32:1, symbol:foo`. Each entry is parsed with the same rules as a
 * top-level row, except that nested `vec` entries are not supported (so a
 * `string` entry cannot contain a comma). An empty `vec` value is an
 * empty vec.
 */
export interface ScValArgRow {
  type: ScValArgType;
  value: string;
}

export interface ScValArgBuilderProps {
  /**
   * Called with the built `xdr.ScVal[]` and the matching typed-prefix
   * serialized args (e.g. `address:G...`, `i128:1000`, `bool:true`,
   * `symbol:transfer`, `string:hello`, `bytes:deadbeef`, `void:`, and
   * `vec:u32:1,symbol:foo` for a vec) whenever every row is valid,
   * including on mount. It is not called while any row is invalid; the
   * offending rows show their errors inline instead.
   */
  onChange?: (scVals: xdr.ScVal[], serializedArgs: string[]) => void;
  /** Rows to start with. Defaults to no rows. */
  initialArgs?: ScValArgRow[];
  /** Optional extra CSS class */
  className?: string;
}

const ARG_TYPES: readonly ScValArgType[] = [
  'address',
  'symbol',
  'string',
  'bool',
  'u32',
  'i32',
  'u64',
  'i64',
  'u128',
  'i128',
  'bytes',
  'vec',
  'void',
];

const INTEGER_BOUNDS: Partial<Record<ScValArgType, { min: bigint; max: bigint }>> = {
  u32: { min: 0n, max: 2n ** 32n - 1n },
  i32: { min: -(2n ** 31n), max: 2n ** 31n - 1n },
  u64: { min: 0n, max: 2n ** 64n - 1n },
  i64: { min: -(2n ** 63n), max: 2n ** 63n - 1n },
  u128: { min: 0n, max: 2n ** 128n - 1n },
  i128: { min: -(2n ** 127n), max: 2n ** 127n - 1n },
};

const SYMBOL_PATTERN = /^[a-zA-Z0-9_]{1,32}$/;

const PLACEHOLDERS: Partial<Record<ScValArgType, string>> = {
  address: 'G... or C...',
  symbol: 'e.g. transfer',
  string: 'e.g. hello',
  u32: 'e.g. 42',
  i32: 'e.g. -42',
  u64: 'e.g. 1000',
  i64: 'e.g. -1000',
  u128: 'e.g. 1000',
  i128: 'e.g. 1000',
  bytes: 'e.g. deadbeef or 0xdeadbeef',
  vec: 'e.g. u32:1, symbol:foo',
};

type ParseResult = { scVal: xdr.ScVal; serialized: string } | { error: string };

function parseInteger(type: ScValArgType, raw: string): ParseResult {
  const bounds = INTEGER_BOUNDS[type];
  if (!bounds) return { error: `Unsupported integer type ${type}.` };
  const range = `an integer between ${bounds.min} and ${bounds.max}`;
  const trimmed = raw.trim();
  const pattern = bounds.min < 0n ? /^-?\d+$/ : /^\d+$/;
  if (!pattern.test(trimmed)) {
    return { error: `Enter ${range}.` };
  }
  const value = BigInt(trimmed);
  if (value < bounds.min || value > bounds.max) {
    return { error: `Enter ${range}.` };
  }
  const scVal =
    type === 'u32' || type === 'i32'
      ? nativeToScVal(Number(value), { type })
      : nativeToScVal(value, { type: type as 'u64' | 'i64' | 'u128' | 'i128' });
  return { scVal, serialized: `${type}:${value}` };
}

function parseBytes(raw: string): ParseResult {
  const hex = raw.trim().replace(/^0x/i, '');
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    return { error: 'Enter even-length hexadecimal (an optional 0x prefix is allowed).' };
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return {
    scVal: nativeToScVal(bytes, { type: 'bytes' }),
    serialized: `bytes:${hex.toLowerCase()}`,
  };
}

function parseVec(raw: string): ParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { scVal: xdr.ScVal.scvVec([]), serialized: 'vec:' };
  }
  const items: xdr.ScVal[] = [];
  const serializedItems: string[] = [];
  const entries = trimmed.split(',');
  for (let i = 0; i < entries.length; i += 1) {
    const entry = (entries[i] ?? '').trim();
    const colon = entry.indexOf(':');
    if (colon <= 0) {
      return { error: `Vec item ${i + 1} must be a typed entry like u32:1.` };
    }
    const itemType = entry.slice(0, colon).trim();
    const itemValue = entry.slice(colon + 1);
    if (itemType === 'vec') {
      return { error: `Vec item ${i + 1}: nested vec values are not supported.` };
    }
    if (!ARG_TYPES.includes(itemType as ScValArgType)) {
      return {
        error: `Vec item ${i + 1}: unknown type "${itemType}". Use a typed entry like u32:1.`,
      };
    }
    const parsed = parseRow({ type: itemType as ScValArgType, value: itemValue });
    if ('error' in parsed) {
      return { error: `Vec item ${i + 1}: ${parsed.error}` };
    }
    items.push(parsed.scVal);
    serializedItems.push(parsed.serialized);
  }
  return { scVal: xdr.ScVal.scvVec(items), serialized: `vec:${serializedItems.join(',')}` };
}

function parseRow(row: ScValArgRow): ParseResult {
  const { type, value } = row;
  switch (type) {
    case 'address': {
      const address = value.trim();
      if (!StrKey.isValidEd25519PublicKey(address) && !StrKey.isValidContract(address)) {
        return { error: 'Enter a valid G... account or C... contract address.' };
      }
      return { scVal: new Address(address).toScVal(), serialized: `address:${address}` };
    }
    case 'symbol': {
      const symbol = value.trim();
      if (!SYMBOL_PATTERN.test(symbol)) {
        return {
          error: 'Symbols are 1-32 characters: letters, numbers, and underscores only.',
        };
      }
      return { scVal: nativeToScVal(symbol, { type: 'symbol' }), serialized: `symbol:${symbol}` };
    }
    case 'string':
      return { scVal: nativeToScVal(value, { type: 'string' }), serialized: `string:${value}` };
    case 'bool': {
      const bool = value.trim();
      if (bool !== 'true' && bool !== 'false') {
        return { error: 'Choose true or false.' };
      }
      return {
        scVal: nativeToScVal(bool === 'true', { type: 'bool' }),
        serialized: `bool:${bool}`,
      };
    }
    case 'bytes':
      return parseBytes(value);
    case 'vec':
      return parseVec(value);
    case 'void':
      return { scVal: xdr.ScVal.scvVoid(), serialized: 'void:' };
    default:
      return parseInteger(type, value);
  }
}

/** Keep bool/void rows in their canonical shape when a type is picked. */
function normalizeRow(row: ScValArgRow): ScValArgRow {
  if (row.type === 'bool') return { type: 'bool', value: row.value === 'false' ? 'false' : 'true' };
  if (row.type === 'void') return { type: 'void', value: '' };
  return row;
}

interface DraftRow extends ScValArgRow {
  id: number;
}

export function ScValArgBuilder({
  onChange,
  initialArgs = [],
  className = '',
}: ScValArgBuilderProps): React.ReactElement {
  const nextId = useRef(initialArgs.length);
  const [rows, setRows] = useState<DraftRow[]>(() =>
    initialArgs.map((row, index) => ({ ...normalizeRow(row), id: index })),
  );
  const idPrefix = useId();

  const parsed = useMemo(() => rows.map((row) => parseRow(row)), [rows]);
  const allValid = parsed.every((result) => !('error' in result));

  // Keep the latest callback in a ref so an inline onChange that changes
  // identity every render cannot re-trigger (or loop) the emit effect.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!allValid) return;
    const scVals: xdr.ScVal[] = [];
    const serializedArgs: string[] = [];
    for (const result of parsed) {
      if ('error' in result) return;
      scVals.push(result.scVal);
      serializedArgs.push(result.serialized);
    }
    onChangeRef.current?.(scVals, serializedArgs);
  }, [parsed, allValid]);

  const updateRow = (id: number, patch: Partial<ScValArgRow>) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...normalizeRow({ ...row, ...patch }), id } : row)),
    );
  };

  const addRow = () => {
    const id = nextId.current;
    nextId.current += 1;
    setRows((prev) => [...prev, { id, type: 'symbol', value: '' }]);
  };

  const removeRow = (id: number) => {
    setRows((prev) => prev.filter((row) => row.id !== id));
  };

  const moveRow = (index: number, direction: -1 | 1) => {
    setRows((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      if (!moved) return prev;
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRowKeyDown = (index: number) => (event: React.KeyboardEvent) => {
    if (!event.altKey) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveRow(index, -1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveRow(index, 1);
    }
  };

  return (
    <div className={`loom-scval-builder ${className}`.trim()}>
      <div className="loom-scval-header">
        <h3>Contract Arguments</h3>
        <button type="button" className="loom-scval-btn loom-scval-btn--primary" onClick={addRow}>
          Add argument
        </button>
      </div>
      <p className="loom-scval-hint">
        Values are entered as-is, without JSON quoting. Reorder a row with its move buttons or
        Alt+ArrowUp / Alt+ArrowDown while focused in the row.
      </p>

      {rows.length === 0 ? (
        <p className="loom-scval-empty">No arguments yet. Add one to get started.</p>
      ) : (
        <ol className="loom-scval-list">
          {rows.map((row, index) => {
            const result = parsed[index];
            const error = result && 'error' in result ? result.error : null;
            const typeId = `${idPrefix}-arg-${row.id}-type`;
            const valueId = `${idPrefix}-arg-${row.id}-value`;
            const errorId = `${idPrefix}-arg-${row.id}-error`;
            const describedBy = error ? errorId : undefined;
            return (
              <li key={row.id} className="loom-scval-row" onKeyDown={handleRowKeyDown(index)}>
                <div className="loom-scval-field loom-scval-field--type">
                  <label htmlFor={typeId}>Argument {index + 1} type</label>
                  <select
                    id={typeId}
                    className="loom-scval-input"
                    value={row.type}
                    onChange={(e) => updateRow(row.id, { type: e.target.value as ScValArgType })}
                  >
                    {ARG_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="loom-scval-field loom-scval-field--value">
                  {row.type === 'void' ? (
                    <>
                      <span className="loom-scval-void-label">Argument {index + 1} value</span>
                      <p className="loom-scval-void">void - no value needed</p>
                    </>
                  ) : (
                    <>
                      <label htmlFor={valueId}>Argument {index + 1} value</label>
                      {row.type === 'bool' ? (
                        <select
                          id={valueId}
                          className="loom-scval-input"
                          value={row.value}
                          aria-invalid={Boolean(error)}
                          aria-describedby={describedBy}
                          onChange={(e) => updateRow(row.id, { value: e.target.value })}
                        >
                          <option value="true">true</option>
                          <option value="false">false</option>
                        </select>
                      ) : (
                        <input
                          id={valueId}
                          type="text"
                          className="loom-scval-input"
                          value={row.value}
                          placeholder={PLACEHOLDERS[row.type]}
                          aria-invalid={Boolean(error)}
                          aria-describedby={describedBy}
                          onChange={(e) => updateRow(row.id, { value: e.target.value })}
                        />
                      )}
                    </>
                  )}
                  {row.type === 'vec' && (
                    <p className="loom-scval-hint">
                      Comma-separated typed entries, e.g. u32:1, symbol:foo. Nested vecs are not
                      supported.
                    </p>
                  )}
                  {error && (
                    <p id={errorId} className="loom-scval-error" role="alert">
                      {error}
                    </p>
                  )}
                </div>

                <div className="loom-scval-actions">
                  <button
                    type="button"
                    className="loom-scval-btn"
                    aria-label={`Move argument ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => moveRow(index, -1)}
                  >
                    Move up
                  </button>
                  <button
                    type="button"
                    className="loom-scval-btn"
                    aria-label={`Move argument ${index + 1} down`}
                    disabled={index === rows.length - 1}
                    onClick={() => moveRow(index, 1)}
                  >
                    Move down
                  </button>
                  <button
                    type="button"
                    className="loom-scval-btn loom-scval-btn--danger"
                    aria-label={`Remove argument ${index + 1}`}
                    onClick={() => removeRow(row.id)}
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
