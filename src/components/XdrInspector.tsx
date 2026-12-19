import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  FeeBumpTransaction,
  TransactionBuilder,
  scValToNative,
  xdr as stellarXdr,
} from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import { CopyButton } from '../primitives/CopyButton';
import './XdrInspector.css';

export type XdrTypeOption =
  'auto' | 'TransactionEnvelope' | 'TransactionResult' | 'TransactionMeta' | 'ScVal';

export type DetectedXdrType = Exclude<XdrTypeOption, 'auto'>;

export interface XdrInspectorProps {
  /** Base64-encoded XDR string to inspect (controlled or initial value) */
  xdr?: string;
  /** XDR type to decode as, or 'auto' to auto-detect (default: 'auto') */
  xdrType?: XdrTypeOption;
  /** Stellar network used for transaction hash calculation (default: 'testnet') */
  network?: NetworkName;
  /** When true, hides paste/edit controls and displays a read-only inspector */
  readOnly?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

interface OperationSummary {
  index: number;
  type: string;
  source?: string;
}

interface EnvelopeOverview {
  kind: 'TransactionEnvelope';
  envelopeType: string;
  isSoroban: boolean;
  source: string;
  feeSource?: string;
  sequence: string;
  fee: string;
  feeXlm: string;
  signatureCount: number;
  txHash: string;
  operations: OperationSummary[];
}

interface ResultOverview {
  kind: 'TransactionResult';
  feeCharged: string;
  feeChargedXlm: string;
  resultCode: string;
  operationResults: string[];
}

interface MetaOverview {
  kind: 'TransactionMeta';
  version: string;
  operationsCount: number;
  hasSorobanMeta: boolean;
  sorobanEventsCount: number;
}

interface ScValOverview {
  kind: 'ScVal';
  scValType: string;
  nativeValue: string;
}

type DecodedOverview = EnvelopeOverview | ResultOverview | MetaOverview | ScValOverview;

interface DecodeSuccess {
  ok: true;
  detectedType: DetectedXdrType;
  overview: DecodedOverview;
  json: JsonValue;
}

interface DecodeError {
  ok: false;
  error: string;
}

type DecodeResult = DecodeSuccess | DecodeError;

const STROOPS_PER_XLM = 10_000_000;

function formatStroopsToXlm(stroops: string): string {
  try {
    const val = BigInt(stroops);
    const whole = val / BigInt(STROOPS_PER_XLM);
    const frac = (val < 0n ? -val : val) % BigInt(STROOPS_PER_XLM);
    if (frac === 0n) {
      return `${whole.toString()} XLM`;
    }
    const fracStr = frac.toString().padStart(7, '0').replace(/0+$/, '');
    return `${whole.toString()}.${fracStr} XLM`;
  } catch {
    return `${stroops} stroops`;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte !== undefined) {
      out += byte.toString(16).padStart(2, '0');
    }
  }
  return out;
}

function safeJsonStringify(value: unknown, space?: number): string {
  return JSON.stringify(
    value,
    (_key, val: unknown) => {
      if (typeof val === 'bigint') {
        return val.toString();
      }
      if (val instanceof Uint8Array) {
        return bytesToHex(val);
      }
      return val;
    },
    space,
  );
}

function serializeXdr(value: unknown, seen = new WeakSet<object>()): JsonValue {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return value;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (value instanceof Uint8Array) {
    return bytesToHex(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeXdr(item, seen));
  }
  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[Circular]';
    }
    seen.add(value);

    const obj = value as Record<string, unknown>;

    // Int64 / Uint64 / Hyper from js-xdr
    if (typeof obj['toBigInt'] === 'function') {
      try {
        return (obj['toBigInt'] as () => bigint)().toString();
      } catch {
        // fallback below
      }
    }

    // XDR Enum: { name: string, value: number }
    if (
      typeof obj['name'] === 'string' &&
      typeof obj['value'] === 'number' &&
      typeof obj['switch'] !== 'function' &&
      obj['_attributes'] === undefined
    ) {
      return obj['name'];
    }

    // XDR Union: has switch() and arm() / value()
    if (typeof obj['switch'] === 'function') {
      const sw = (obj['switch'] as () => unknown)();
      const swName =
        sw && typeof sw === 'object' && typeof (sw as Record<string, unknown>)['name'] === 'string'
          ? ((sw as Record<string, unknown>)['name'] as string)
          : String(sw);
      const arm =
        typeof obj['arm'] === 'function' ? (obj['arm'] as () => string | undefined)() : undefined;
      const innerVal =
        typeof obj['value'] === 'function' ? (obj['value'] as () => unknown)() : undefined;

      if (!arm || innerVal === undefined) {
        return swName;
      }

      return {
        _switch: swName,
        [arm]: serializeXdr(innerVal, seen),
      };
    }

    // XDR Struct: has _attributes
    if (obj['_attributes'] && typeof obj['_attributes'] === 'object') {
      const attrs = obj['_attributes'] as Record<string, unknown>;
      const result: Record<string, JsonValue> = {};
      for (const [k, v] of Object.entries(attrs)) {
        result[k] = serializeXdr(v, seen);
      }
      return result;
    }

    // Plain object fallback
    const result: Record<string, JsonValue> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v !== 'function') {
        result[k] = serializeXdr(v, seen);
      }
    }
    return result;
  }

  return String(value);
}

const SOROBAN_OP_TYPES = new Set(['invokeHostFunction', 'extendFootprintTtl', 'restoreFootprint']);

function decodeEnvelope(rawXdr: string, network: NetworkName): DecodeSuccess {
  const env = stellarXdr.TransactionEnvelope.fromXDR(rawXdr, 'base64');
  const networkPassphrase = NETWORK_PRESETS[network].networkPassphrase;
  const parsedTx = TransactionBuilder.fromXDR(rawXdr, networkPassphrase);
  const envType = String(env.type);
  const txHash = bytesToHex(parsedTx.hash());

  if (parsedTx instanceof FeeBumpTransaction) {
    const inner = parsedTx.innerTransaction;
    const ops: OperationSummary[] = inner.operations.map((op, index) => ({
      index,
      type: op.type,
      ...(op.source ? { source: op.source } : {}),
    }));
    const isSoroban = ops.some((op) => SOROBAN_OP_TYPES.has(op.type));
    const fee = String(parsedTx.fee);

    return {
      ok: true,
      detectedType: 'TransactionEnvelope',
      overview: {
        kind: 'TransactionEnvelope',
        envelopeType: envType,
        isSoroban,
        source: inner.source,
        feeSource: parsedTx.feeSource,
        sequence: String(inner.sequence),
        fee,
        feeXlm: formatStroopsToXlm(fee),
        signatureCount: parsedTx.signatures.length + inner.signatures.length,
        txHash,
        operations: ops,
      },
      json: serializeXdr(env),
    };
  }

  const ops: OperationSummary[] = parsedTx.operations.map((op, index) => ({
    index,
    type: op.type,
    ...(op.source ? { source: op.source } : {}),
  }));
  const isSoroban = ops.some((op) => SOROBAN_OP_TYPES.has(op.type));
  const fee = String(parsedTx.fee);

  return {
    ok: true,
    detectedType: 'TransactionEnvelope',
    overview: {
      kind: 'TransactionEnvelope',
      envelopeType: envType,
      isSoroban,
      source: parsedTx.source,
      sequence: String(parsedTx.sequence),
      fee,
      feeXlm: formatStroopsToXlm(fee),
      signatureCount: parsedTx.signatures.length,
      txHash,
      operations: ops,
    },
    json: serializeXdr(env),
  };
}

function decodeResult(rawXdr: string): DecodeSuccess {
  const res = stellarXdr.TransactionResult.fromXDR(rawXdr, 'base64');
  const feeCharged = res.feeCharged.toString();
  const innerResult = res.result;
  const resultCode = String(innerResult.type);
  const operationResults: string[] = [];

  const innerVal = innerResult.value;
  if (Array.isArray(innerVal)) {
    for (const opRes of innerVal) {
      if (opRes && typeof opRes === 'object' && 'type' in opRes) {
        const opType = String((opRes as { type: unknown }).type);
        if (opType === 'opInner' && 'tr' in opRes) {
          const tr = (opRes as { tr: { type: unknown; value?: unknown } }).tr;
          const trVal = tr.value;
          const trCode =
            trVal && typeof trVal === 'object' && 'type' in trVal
              ? String((trVal as { type: unknown }).type)
              : String(tr.type);
          operationResults.push(`${String(tr.type)}: ${trCode}`);
        } else {
          operationResults.push(opType);
        }
      }
    }
  }

  return {
    ok: true,
    detectedType: 'TransactionResult',
    overview: {
      kind: 'TransactionResult',
      feeCharged,
      feeChargedXlm: formatStroopsToXlm(feeCharged),
      resultCode,
      operationResults,
    },
    json: serializeXdr(res),
  };
}

function decodeMeta(rawXdr: string): DecodeSuccess {
  const meta = stellarXdr.TransactionMeta.fromXDR(rawXdr, 'base64');
  const version = String(meta.type);
  const val = meta.value;

  let operationsCount = 0;
  let hasSorobanMeta = false;
  let sorobanEventsCount = 0;

  if (Array.isArray(val)) {
    operationsCount = val.length;
  } else if (val && typeof val === 'object') {
    const obj = val as {
      operations?: unknown[];
      sorobanMeta?: { events?: unknown[] } | null;
    };
    if (Array.isArray(obj.operations)) {
      operationsCount = obj.operations.length;
    }
    if (obj.sorobanMeta) {
      hasSorobanMeta = true;
      if (Array.isArray(obj.sorobanMeta.events)) {
        sorobanEventsCount = obj.sorobanMeta.events.length;
      }
    }
  }

  return {
    ok: true,
    detectedType: 'TransactionMeta',
    overview: {
      kind: 'TransactionMeta',
      version,
      operationsCount,
      hasSorobanMeta,
      sorobanEventsCount,
    },
    json: serializeXdr(meta),
  };
}

function decodeScVal(rawXdr: string): DecodeSuccess {
  const scVal = stellarXdr.ScVal.fromXDR(rawXdr, 'base64');
  const scValType = String(scVal.type);
  let nativeValue: string;
  try {
    const native = scValToNative(scVal) as unknown;
    nativeValue =
      typeof native === 'string'
        ? native
        : typeof native === 'bigint'
          ? native.toString()
          : safeJsonStringify(native, 2);
  } catch {
    nativeValue = safeJsonStringify(serializeXdr(scVal), 2);
  }

  return {
    ok: true,
    detectedType: 'ScVal',
    overview: {
      kind: 'ScVal',
      scValType,
      nativeValue,
    },
    json: serializeXdr(scVal),
  };
}

function decodeXdrInput(
  rawInput: string,
  xdrType: XdrTypeOption,
  network: NetworkName,
): DecodeResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: '' };
  }

  if (xdrType !== 'auto') {
    try {
      switch (xdrType) {
        case 'TransactionEnvelope':
          return decodeEnvelope(trimmed, network);
        case 'TransactionResult':
          return decodeResult(trimmed);
        case 'TransactionMeta':
          return decodeMeta(trimmed);
        case 'ScVal':
          return decodeScVal(trimmed);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: `Failed to decode as ${xdrType}: ${msg}`,
      };
    }
  }

  // Auto-detect order: TransactionEnvelope -> TransactionResult -> TransactionMeta -> ScVal
  const decoders: Array<() => DecodeSuccess> = [
    () => decodeEnvelope(trimmed, network),
    () => decodeResult(trimmed),
    () => decodeMeta(trimmed),
    () => decodeScVal(trimmed),
  ];

  for (const decode of decoders) {
    try {
      return decode();
    } catch {
      // Try next decoder
    }
  }

  return {
    ok: false,
    error:
      'Unable to decode XDR as TransactionEnvelope, TransactionResult, TransactionMeta, or ScVal. Verify that the input is valid base64-encoded Stellar XDR.',
  };
}

function matchesSearch(key: string | undefined, value: JsonValue, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (key && key.toLowerCase().includes(q)) return true;
  if (value === null) return 'null'.includes(q);
  if (typeof value === 'string') return value.toLowerCase().includes(q);
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).toLowerCase().includes(q);
  }
  if (Array.isArray(value)) {
    return value.some((item, idx) => matchesSearch(String(idx), item, q));
  }
  return Object.entries(value).some(([k, v]) => matchesSearch(k, v, q));
}

interface JsonTreeNodeProps {
  nodeKey?: string;
  value: JsonValue;
  depth: number;
  searchQuery: string;
}

function JsonTreeNode({
  nodeKey,
  value,
  depth,
  searchQuery,
}: JsonTreeNodeProps): React.ReactElement | null {
  const [expanded, setExpanded] = useState(depth < 2);

  const isExpandable = value !== null && typeof value === 'object';
  const hasSearch = searchQuery.trim().length > 0;
  const isVisible = useMemo(
    () => matchesSearch(nodeKey, value, searchQuery.trim()),
    [nodeKey, value, searchQuery],
  );

  if (!isVisible) {
    return null;
  }

  const effectiveExpanded = hasSearch ? true : expanded;

  if (!isExpandable) {
    let valueClass = 'loom-xdr-json-null';
    let display = 'null';
    if (typeof value === 'string') {
      valueClass = 'loom-xdr-json-string';
      display = `"${value}"`;
    } else if (typeof value === 'number') {
      valueClass = 'loom-xdr-json-number';
      display = String(value);
    } else if (typeof value === 'boolean') {
      valueClass = 'loom-xdr-json-boolean';
      display = String(value);
    }

    return (
      <div className="loom-xdr-tree-leaf" role="treeitem" aria-level={depth + 1}>
        {nodeKey !== undefined && <span className="loom-xdr-json-key">{nodeKey}: </span>}
        <span className={valueClass}>{display}</span>
      </div>
    );
  }

  const entries: Array<[string, JsonValue]> = Array.isArray(value)
    ? value.map((v, i) => [String(i), v])
    : Object.entries(value);
  const summaryLabel = Array.isArray(value)
    ? `Array(${entries.length})`
    : `{${entries.length} ${entries.length === 1 ? 'key' : 'keys'}}`;

  return (
    <div
      className="loom-xdr-tree-branch"
      role="treeitem"
      aria-expanded={effectiveExpanded}
      aria-level={depth + 1}
    >
      <button
        type="button"
        className="loom-xdr-tree-toggle"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={effectiveExpanded}
      >
        <span className="loom-xdr-tree-caret" aria-hidden="true">
          {effectiveExpanded ? '▾' : '▸'}
        </span>
        {nodeKey !== undefined && <span className="loom-xdr-json-key">{nodeKey}: </span>}
        <span className="loom-xdr-json-summary">{summaryLabel}</span>
      </button>
      {effectiveExpanded && (
        <div className="loom-xdr-tree-children" role="group">
          {entries.map(([k, v]) => (
            <JsonTreeNode
              key={k}
              nodeKey={k}
              value={v}
              depth={depth + 1}
              searchQuery={searchQuery}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function XdrInspector({
  xdr = '',
  xdrType = 'auto',
  network = 'testnet',
  readOnly = false,
  className = '',
}: XdrInspectorProps): React.ReactElement {
  const [inputXdr, setInputXdr] = useState(xdr);
  const [selectedType, setSelectedType] = useState<XdrTypeOption>(xdrType);
  const [activeTab, setActiveTab] = useState<'overview' | 'json'>('overview');
  const [searchQuery, setSearchQuery] = useState('');

  const baseId = useId();
  const inputId = `${baseId}-xdr-input`;
  const typeSelectId = `${baseId}-xdr-type`;
  const searchId = `${baseId}-json-search`;
  const overviewTabId = `${baseId}-tab-overview`;
  const jsonTabId = `${baseId}-tab-json`;
  const overviewPanelId = `${baseId}-panel-overview`;
  const jsonPanelId = `${baseId}-panel-json`;

  useEffect(() => {
    setInputXdr(xdr);
  }, [xdr]);

  useEffect(() => {
    setSelectedType(xdrType);
  }, [xdrType]);

  const effectiveXdr = readOnly ? xdr : inputXdr;
  const effectiveType = readOnly ? xdrType : selectedType;

  const decoded = useMemo(
    () => decodeXdrInput(effectiveXdr, effectiveType, network),
    [effectiveXdr, effectiveType, network],
  );

  const formattedJson = useMemo(() => {
    if (!decoded.ok) return '';
    return safeJsonStringify(decoded.json, 2);
  }, [decoded]);

  const handleTabKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab((prev) => (prev === 'overview' ? 'json' : 'overview'));
    }
  }, []);

  const rootClass = className ? `loom-xdr-inspector ${className}`.trim() : 'loom-xdr-inspector';

  return (
    <section className={rootClass} aria-label="XDR Inspector">
      <div className="loom-xdr-header">
        <div className="loom-xdr-title-row">
          <h3>XDR Inspector</h3>
          {decoded.ok && (
            <span className="loom-xdr-type-badge" data-testid="xdr-detected-type">
              {decoded.detectedType}
            </span>
          )}
        </div>
        {!readOnly && (
          <div className="loom-xdr-controls">
            <label htmlFor={typeSelectId} className="loom-xdr-label">
              Type
            </label>
            <select
              id={typeSelectId}
              className="loom-xdr-select"
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as XdrTypeOption)}
            >
              <option value="auto">Auto-detect</option>
              <option value="TransactionEnvelope">TransactionEnvelope</option>
              <option value="TransactionResult">TransactionResult</option>
              <option value="TransactionMeta">TransactionMeta</option>
              <option value="ScVal">ScVal</option>
            </select>
            {inputXdr.length > 0 && (
              <button type="button" className="loom-xdr-clear-btn" onClick={() => setInputXdr('')}>
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {!readOnly && (
        <div className="loom-xdr-input-group">
          <label htmlFor={inputId} className="loom-xdr-label">
            Base64 XDR
          </label>
          <textarea
            id={inputId}
            className="loom-xdr-textarea"
            rows={4}
            placeholder="Paste base64-encoded TransactionEnvelope, TransactionResult, TransactionMeta, or ScVal XDR..."
            value={inputXdr}
            onChange={(e) => setInputXdr(e.target.value)}
            spellCheck={false}
          />
        </div>
      )}

      {!decoded.ok && decoded.error && (
        <div className="loom-xdr-error" role="alert">
          {decoded.error}
        </div>
      )}

      {!decoded.ok && !decoded.error && (
        <div className="loom-xdr-empty">
          {readOnly ? 'No XDR provided.' : 'Paste a base64 XDR string above to inspect it offline.'}
        </div>
      )}

      {decoded.ok && (
        <div className="loom-xdr-results">
          <div className="loom-xdr-tablist" role="tablist" aria-label="XDR Inspector Views">
            <button
              id={overviewTabId}
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              aria-controls={overviewPanelId}
              tabIndex={activeTab === 'overview' ? 0 : -1}
              className={`loom-xdr-tab ${activeTab === 'overview' ? 'loom-xdr-tab--active' : ''}`}
              onClick={() => setActiveTab('overview')}
              onKeyDown={handleTabKeyDown}
            >
              Overview
            </button>
            <button
              id={jsonTabId}
              type="button"
              role="tab"
              aria-selected={activeTab === 'json'}
              aria-controls={jsonPanelId}
              tabIndex={activeTab === 'json' ? 0 : -1}
              className={`loom-xdr-tab ${activeTab === 'json' ? 'loom-xdr-tab--active' : ''}`}
              onClick={() => setActiveTab('json')}
              onKeyDown={handleTabKeyDown}
            >
              JSON Tree
            </button>
          </div>

          {activeTab === 'overview' && (
            <div
              id={overviewPanelId}
              role="tabpanel"
              aria-labelledby={overviewTabId}
              className="loom-xdr-panel"
            >
              {decoded.overview.kind === 'TransactionEnvelope' && (
                <div className="loom-xdr-overview-grid">
                  <dl className="loom-xdr-dl">
                    <div className="loom-xdr-dl-row">
                      <dt>Envelope Type</dt>
                      <dd>
                        <code>{decoded.overview.envelopeType}</code>
                        {decoded.overview.isSoroban && (
                          <span className="loom-xdr-soroban-pill">Soroban</span>
                        )}
                      </dd>
                    </div>
                    {decoded.overview.feeSource && (
                      <div className="loom-xdr-dl-row">
                        <dt>Fee Source</dt>
                        <dd className="loom-xdr-mono">{decoded.overview.feeSource}</dd>
                      </div>
                    )}
                    <div className="loom-xdr-dl-row">
                      <dt>Source Account</dt>
                      <dd className="loom-xdr-mono">{decoded.overview.source}</dd>
                    </div>
                    <div className="loom-xdr-dl-row">
                      <dt>Sequence</dt>
                      <dd className="loom-xdr-mono">{decoded.overview.sequence}</dd>
                    </div>
                    <div className="loom-xdr-dl-row">
                      <dt>Fee</dt>
                      <dd>
                        {decoded.overview.fee} stroops ({decoded.overview.feeXlm})
                      </dd>
                    </div>
                    <div className="loom-xdr-dl-row">
                      <dt>Signatures</dt>
                      <dd>{decoded.overview.signatureCount}</dd>
                    </div>
                    <div className="loom-xdr-dl-row">
                      <dt>Transaction Hash ({network})</dt>
                      <dd className="loom-xdr-mono">{decoded.overview.txHash}</dd>
                    </div>
                  </dl>

                  <div className="loom-xdr-ops">
                    <h4>Operations ({decoded.overview.operations.length})</h4>
                    {decoded.overview.operations.length === 0 ? (
                      <p className="loom-xdr-muted">No operations.</p>
                    ) : (
                      <ol className="loom-xdr-op-list">
                        {decoded.overview.operations.map((op) => (
                          <li key={op.index} className="loom-xdr-op-item">
                            <span className="loom-xdr-op-type">{op.type}</span>
                            {op.source && (
                              <span className="loom-xdr-op-source">source: {op.source}</span>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>
              )}

              {decoded.overview.kind === 'TransactionResult' && (
                <div className="loom-xdr-overview-grid">
                  <dl className="loom-xdr-dl">
                    <div className="loom-xdr-dl-row">
                      <dt>Result Code</dt>
                      <dd>
                        <code>{decoded.overview.resultCode}</code>
                      </dd>
                    </div>
                    <div className="loom-xdr-dl-row">
                      <dt>Fee Charged</dt>
                      <dd>
                        {decoded.overview.feeCharged} stroops ({decoded.overview.feeChargedXlm})
                      </dd>
                    </div>
                  </dl>
                  {decoded.overview.operationResults.length > 0 && (
                    <div className="loom-xdr-ops">
                      <h4>Operation Results ({decoded.overview.operationResults.length})</h4>
                      <ol className="loom-xdr-op-list">
                        {decoded.overview.operationResults.map((opRes, idx) => (
                          <li key={idx} className="loom-xdr-op-item">
                            <code>{opRes}</code>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}

              {decoded.overview.kind === 'TransactionMeta' && (
                <dl className="loom-xdr-dl">
                  <div className="loom-xdr-dl-row">
                    <dt>Meta Version</dt>
                    <dd>
                      <code>{decoded.overview.version}</code>
                    </dd>
                  </div>
                  <div className="loom-xdr-dl-row">
                    <dt>Operations Meta</dt>
                    <dd>{decoded.overview.operationsCount}</dd>
                  </div>
                  <div className="loom-xdr-dl-row">
                    <dt>Soroban Meta</dt>
                    <dd>{decoded.overview.hasSorobanMeta ? 'Present' : 'None'}</dd>
                  </div>
                  {decoded.overview.hasSorobanMeta && (
                    <div className="loom-xdr-dl-row">
                      <dt>Soroban Events</dt>
                      <dd>{decoded.overview.sorobanEventsCount}</dd>
                    </div>
                  )}
                </dl>
              )}

              {decoded.overview.kind === 'ScVal' && (
                <dl className="loom-xdr-dl">
                  <div className="loom-xdr-dl-row">
                    <dt>ScVal Type</dt>
                    <dd>
                      <code>{decoded.overview.scValType}</code>
                    </dd>
                  </div>
                  <div className="loom-xdr-dl-row">
                    <dt>Decoded Value</dt>
                    <dd>
                      <pre className="loom-xdr-pre">{decoded.overview.nativeValue}</pre>
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          )}

          {activeTab === 'json' && (
            <div
              id={jsonPanelId}
              role="tabpanel"
              aria-labelledby={jsonTabId}
              className="loom-xdr-panel"
            >
              <div className="loom-xdr-json-toolbar">
                <label htmlFor={searchId} className="loom-xdr-sr-only">
                  Filter JSON tree
                </label>
                <input
                  id={searchId}
                  type="search"
                  className="loom-xdr-search"
                  placeholder="Filter keys or values..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <CopyButton
                  value={formattedJson}
                  label="Copy JSON"
                  copiedLabel="Copied JSON!"
                  ariaLabel="Copy decoded JSON to clipboard"
                  className="loom-xdr-copy-btn"
                />
              </div>
              <div className="loom-xdr-tree" role="tree" aria-label="Decoded XDR JSON Tree">
                <JsonTreeNode value={decoded.json} depth={0} searchQuery={searchQuery} />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
