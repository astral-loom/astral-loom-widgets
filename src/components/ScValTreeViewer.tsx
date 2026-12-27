import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Address, scValToBigInt, xdr } from '@stellar/stellar-sdk';
import { CopyButton } from '../primitives';
import './ScValTreeViewer.css';

export interface ScValTreeViewerProps {
  /** SDK `xdr.ScVal` instance or base64-encoded `ScVal` XDR string. */
  value: xdr.ScVal | string;
  /** Default depth to expand branches automatically (default: `2`). */
  defaultExpandDepth?: number;
  /** Whether to render type badges next to each node (default: `true`). */
  showTypes?: boolean;
  /** Maximum recursion depth before truncating nested values (default: `12`). */
  maxDepth?: number;
  /** Optional extra CSS class. */
  className?: string;
}

export interface ScValTreeNode {
  id: string;
  label?: string;
  typeBadge: string;
  displayValue: string;
  utf8Preview?: string;
  copyValue: string;
  children?: ScValTreeNode[];
  truncated?: boolean;
}

const DEFAULT_MAX_DEPTH = 12;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function extractUint8Array(raw: unknown): Uint8Array {
  if (raw instanceof Uint8Array) return raw;
  if (raw && typeof raw === 'object' && 'value' in raw) {
    const inner = (raw as { value: unknown }).value;
    if (inner instanceof Uint8Array) return inner;
  }
  if (raw && typeof raw === 'object' && 'bytes' in raw) {
    const inner = (raw as { bytes: unknown }).bytes;
    if (inner instanceof Uint8Array) return inner;
  }
  return new Uint8Array();
}

function decodeXdrText(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (raw instanceof Uint8Array) {
    return new TextDecoder('utf-8').decode(raw);
  }
  if (raw && typeof raw === 'object' && 'bytes' in raw) {
    const bytes = (raw as { bytes: unknown }).bytes;
    if (bytes instanceof Uint8Array) {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
  return String(raw ?? '');
}

function tryPrintableUtf8(bytes: Uint8Array): string | undefined {
  if (bytes.length === 0 || bytes.length > 256) return undefined;
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    for (let i = 0; i < decoded.length; i++) {
      const code = decoded.charCodeAt(i);
      if (code < 0x20 || code === 0x7f) return undefined;
    }
    return decoded;
  } catch {
    return undefined;
  }
}

function formatScError(err: xdr.ScError): string {
  if (err.type === 'sceContract') {
    return `ContractError(${err.contractCode})`;
  }
  if ('code' in err && err.code !== undefined) {
    const code = err.code as unknown;
    if (code && typeof code === 'object' && 'name' in code) {
      return `${err.type}(${String((code as { name: string }).name)})`;
    }
    return `${err.type}(${String(code)})`;
  }
  return err.type;
}

function decodeScValScalar(val: xdr.ScVal): {
  typeBadge: string;
  displayValue: string;
  utf8Preview?: string;
  copyValue: string;
} {
  switch (val.type) {
    case 'scvBool': {
      const s = String(val.b);
      return { typeBadge: 'bool', displayValue: s, copyValue: s };
    }
    case 'scvVoid':
      return { typeBadge: 'void', displayValue: 'void', copyValue: 'void' };
    case 'scvError': {
      const s = formatScError(val.error);
      return { typeBadge: 'error', displayValue: s, copyValue: s };
    }
    case 'scvU32': {
      const s = String(val.u32);
      return { typeBadge: 'u32', displayValue: s, copyValue: s };
    }
    case 'scvI32': {
      const s = String(val.i32);
      return { typeBadge: 'i32', displayValue: s, copyValue: s };
    }
    case 'scvU64': {
      const s = val.u64.toString();
      return { typeBadge: 'u64', displayValue: s, copyValue: s };
    }
    case 'scvI64': {
      const s = val.i64.toString();
      return { typeBadge: 'i64', displayValue: s, copyValue: s };
    }
    case 'scvTimepoint': {
      const s = val.timepoint.toString();
      return { typeBadge: 'timepoint', displayValue: s, copyValue: s };
    }
    case 'scvDuration': {
      const s = val.duration.toString();
      return { typeBadge: 'duration', displayValue: s, copyValue: s };
    }
    case 'scvU128': {
      const s = scValToBigInt(val).toString();
      return { typeBadge: 'u128', displayValue: s, copyValue: s };
    }
    case 'scvI128': {
      const s = scValToBigInt(val).toString();
      return { typeBadge: 'i128', displayValue: s, copyValue: s };
    }
    case 'scvU256': {
      const s = scValToBigInt(val).toString();
      return { typeBadge: 'u256', displayValue: s, copyValue: s };
    }
    case 'scvI256': {
      const s = scValToBigInt(val).toString();
      return { typeBadge: 'i256', displayValue: s, copyValue: s };
    }
    case 'scvBytes': {
      const uint8 = extractUint8Array(val.bytes);
      const hex = `0x${bytesToHex(uint8)}`;
      const utf8Preview = tryPrintableUtf8(uint8);
      return {
        typeBadge: 'bytes',
        displayValue: `${hex} (${uint8.length} B)`,
        ...(utf8Preview !== undefined ? { utf8Preview } : {}),
        copyValue: hex,
      };
    }
    case 'scvString': {
      const s = decodeXdrText(val.str);
      return { typeBadge: 'string', displayValue: `"${s}"`, copyValue: s };
    }
    case 'scvSymbol': {
      const s = decodeXdrText(val.sym);
      return { typeBadge: 'symbol', displayValue: s, copyValue: s };
    }
    case 'scvAddress': {
      const addr = Address.fromScVal(val).toString();
      return { typeBadge: 'address', displayValue: addr, copyValue: addr };
    }
    case 'scvLedgerKeyContractInstance':
      return {
        typeBadge: 'ledgerKeyContractInstance',
        displayValue: 'ContractInstance',
        copyValue: 'ContractInstance',
      };
    case 'scvLedgerKeyNonce': {
      const nonce = val.nonceKey.nonce.toString();
      return { typeBadge: 'ledgerKeyNonce', displayValue: nonce, copyValue: nonce };
    }
    default: {
      const fallback = val.toXDR('base64');
      return { typeBadge: val.type, displayValue: fallback, copyValue: fallback };
    }
  }
}

/**
 * Produces a concise, BigInt-safe human-readable summary for any `xdr.ScVal`.
 */
export function formatScValSummary(val: xdr.ScVal, depth = 0): string {
  if (depth >= 4) return '…';
  if (val.type === 'scvVec') {
    const items = val.vec ?? [];
    if (items.length === 0) return '[]';
    const preview = items
      .slice(0, 4)
      .map((item) => formatScValSummary(item, depth + 1))
      .join(', ');
    return items.length > 4 ? `[${preview}, … +${items.length - 4}]` : `[${preview}]`;
  }
  if (val.type === 'scvMap') {
    const entries = val.map ?? [];
    if (entries.length === 0) return '{}';
    const preview = entries
      .slice(0, 3)
      .map(
        (entry) =>
          `${formatScValSummary(entry.key, depth + 1)}: ${formatScValSummary(entry.val, depth + 1)}`,
      )
      .join(', ');
    return entries.length > 3 ? `{${preview}, … +${entries.length - 3}}` : `{${preview}}`;
  }
  if (val.type === 'scvContractInstance') {
    return 'ContractInstance';
  }
  return decodeScValScalar(val).displayValue;
}

function buildScValTree(
  val: xdr.ScVal,
  id: string,
  depth: number,
  maxDepth: number,
  label?: string,
): ScValTreeNode {
  if (
    depth >= maxDepth &&
    (val.type === 'scvVec' || val.type === 'scvMap' || val.type === 'scvContractInstance')
  ) {
    const typeBadge =
      val.type === 'scvVec' ? 'vec' : val.type === 'scvMap' ? 'map' : 'contractInstance';
    return {
      id,
      ...(label !== undefined ? { label } : {}),
      typeBadge,
      displayValue: `Max nesting depth (${maxDepth}) reached`,
      copyValue: val.toXDR('base64'),
      truncated: true,
    };
  }

  if (val.type === 'scvVec') {
    const items = val.vec ?? [];
    const children = items.map((item, idx) =>
      buildScValTree(item, `${id}.${idx}`, depth + 1, maxDepth, `[${idx}]`),
    );
    return {
      id,
      ...(label !== undefined ? { label } : {}),
      typeBadge: 'vec',
      displayValue: `Vec(${items.length})`,
      copyValue: formatScValSummary(val),
      children,
    };
  }

  if (val.type === 'scvMap') {
    const entries = val.map ?? [];
    const children = entries.map((entry, idx) => {
      const keyVal = entry.key;
      const isScalarKey =
        keyVal.type !== 'scvVec' &&
        keyVal.type !== 'scvMap' &&
        keyVal.type !== 'scvContractInstance';

      if (isScalarKey) {
        const keyLabel = decodeScValScalar(keyVal).displayValue;
        return buildScValTree(entry.val, `${id}.${idx}`, depth + 1, maxDepth, keyLabel);
      }

      return {
        id: `${id}.${idx}`,
        label: `entry[${idx}]`,
        typeBadge: 'mapEntry',
        displayValue: 'Key / Value',
        copyValue: `${formatScValSummary(keyVal)}: ${formatScValSummary(entry.val)}`,
        children: [
          buildScValTree(keyVal, `${id}.${idx}.key`, depth + 2, maxDepth, 'key'),
          buildScValTree(entry.val, `${id}.${idx}.val`, depth + 2, maxDepth, 'value'),
        ],
      };
    });
    return {
      id,
      ...(label !== undefined ? { label } : {}),
      typeBadge: 'map',
      displayValue: `Map(${entries.length})`,
      copyValue: formatScValSummary(val),
      children,
    };
  }

  if (val.type === 'scvContractInstance') {
    const instance = val.instance;
    const execName = instance.executable.type;
    const storage = instance.storage ?? [];
    const children: ScValTreeNode[] = [
      {
        id: `${id}.executable`,
        label: 'executable',
        typeBadge: 'executable',
        displayValue: execName,
        copyValue: execName,
      },
      {
        id: `${id}.storage`,
        label: 'storage',
        typeBadge: 'map',
        displayValue: `Map(${storage.length})`,
        copyValue: `Map(${storage.length})`,
        children: storage.map((entry, idx) =>
          buildScValTree(
            entry.val,
            `${id}.storage.${idx}`,
            depth + 2,
            maxDepth,
            formatScValSummary(entry.key),
          ),
        ),
      },
    ];
    return {
      id,
      ...(label !== undefined ? { label } : {}),
      typeBadge: 'contractInstance',
      displayValue: `ContractInstance(${storage.length} storage entries)`,
      copyValue: val.toXDR('base64'),
      children,
    };
  }

  const scalar = decodeScValScalar(val);
  return {
    id,
    ...(label !== undefined ? { label } : {}),
    ...scalar,
  };
}

function collectExpandableIds(
  node: ScValTreeNode,
  depth: number,
  maxExpandDepth: number,
  out: Set<string>,
): void {
  if (node.children && node.children.length > 0) {
    if (depth < maxExpandDepth) {
      out.add(node.id);
    }
    for (const child of node.children) {
      collectExpandableIds(child, depth + 1, maxExpandDepth, out);
    }
  }
}

function parseScValInput(value: xdr.ScVal | string): { scVal?: xdr.ScVal; error?: string } {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return { error: 'ScVal XDR string is empty.' };
    }
    try {
      return { scVal: xdr.ScVal.fromXDR(trimmed, 'base64') };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid base64 ScVal XDR.';
      return { error: `Invalid ScVal XDR: ${msg}` };
    }
  }
  if (!value || typeof value !== 'object' || typeof value.type !== 'string') {
    return { error: 'Invalid ScVal object provided.' };
  }
  return { scVal: value };
}

/**
 * Collapsible interactive tree viewer for arbitrarily nested Soroban `xdr.ScVal` values.
 * Supports every `ScVal` discriminant, BigInt 128/256-bit integers, hex + UTF-8 byte previews,
 * per-node copy buttons, Expand All / Collapse All toolbar, max-depth protection, and full
 * WAI-ARIA keyboard tree navigation (`ArrowRight`, `ArrowLeft`, `ArrowDown`, `ArrowUp`).
 */
export function ScValTreeViewer({
  value,
  defaultExpandDepth = 2,
  showTypes = true,
  maxDepth = DEFAULT_MAX_DEPTH,
  className = '',
}: ScValTreeViewerProps): React.ReactElement {
  const safeMaxDepth = Math.max(1, maxDepth);

  const parsed = useMemo(() => {
    const res = parseScValInput(value);
    if (res.error || !res.scVal) {
      return { error: res.error ?? 'Failed to decode ScVal.' };
    }
    try {
      const root = buildScValTree(res.scVal, 'root', 0, safeMaxDepth);
      return { root };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to inspect ScVal.';
      return { error: `Failed to decode ScVal: ${msg}` };
    }
  }, [value, safeMaxDepth]);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    if (parsed.root) {
      collectExpandableIds(parsed.root, 0, defaultExpandDepth, initial);
    }
    return initial;
  });

  useEffect(() => {
    const next = new Set<string>();
    if (parsed.root) {
      collectExpandableIds(parsed.root, 0, defaultExpandDepth, next);
    }
    setExpandedIds(next);
  }, [parsed.root, defaultExpandDepth]);

  const treeRef = useRef<HTMLUListElement | null>(null);

  const toggleNode = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    if (!parsed.root) return;
    const all = new Set<string>();
    collectExpandableIds(parsed.root, 0, Number.POSITIVE_INFINITY, all);
    setExpandedIds(all);
  }, [parsed.root]);

  const handleCollapseAll = useCallback(() => {
    setExpandedIds(new Set());
  }, []);

  const handleItemKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLLIElement>, node: ScValTreeNode) => {
      if (e.target !== e.currentTarget) return;
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isExpanded = expandedIds.has(node.id);

      const getVisibleItems = (): HTMLLIElement[] => {
        if (!treeRef.current) return [];
        return Array.from(treeRef.current.querySelectorAll<HTMLLIElement>('[role="treeitem"]'));
      };

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (hasChildren && !isExpanded) {
          setExpandedIds((prev) => new Set(prev).add(node.id));
        } else if (hasChildren && isExpanded) {
          const items = getVisibleItems();
          const idx = items.indexOf(e.currentTarget);
          const nextItem = items[idx + 1];
          nextItem?.focus();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (hasChildren && isExpanded) {
          setExpandedIds((prev) => {
            const next = new Set(prev);
            next.delete(node.id);
            return next;
          });
        } else {
          const parentGroup = e.currentTarget.parentElement;
          const parentItem = parentGroup?.closest<HTMLLIElement>('[role="treeitem"]');
          parentItem?.focus();
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const items = getVisibleItems();
        const idx = items.indexOf(e.currentTarget);
        const nextItem = items[idx + 1];
        nextItem?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const items = getVisibleItems();
        const idx = items.indexOf(e.currentTarget);
        const prevItem = items[idx - 1];
        prevItem?.focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (hasChildren) {
          e.preventDefault();
          toggleNode(node.id);
        }
      }
    },
    [expandedIds, toggleNode],
  );

  if (parsed.error || !parsed.root) {
    return (
      <div className={`loom-scval-viewer ${className}`.trim()}>
        <div role="alert" className="loom-scval-error">
          {parsed.error ?? 'Unable to render ScVal.'}
        </div>
      </div>
    );
  }

  const renderNode = (node: ScValTreeNode, level: number): React.ReactElement => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isExpanded = hasChildren && expandedIds.has(node.id);

    return (
      <li
        key={node.id}
        role="treeitem"
        aria-level={level}
        aria-expanded={hasChildren ? isExpanded : undefined}
        tabIndex={0}
        className="loom-scval-item"
        onKeyDown={(e) => handleItemKeyDown(e, node)}
      >
        <div className="loom-scval-row">
          {hasChildren ? (
            <button
              type="button"
              className="loom-scval-toggle"
              onClick={() => toggleNode(node.id)}
              aria-label={
                isExpanded
                  ? `Collapse ${node.label ?? node.typeBadge}`
                  : `Expand ${node.label ?? node.typeBadge}`
              }
            >
              <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>
            </button>
          ) : (
            <span className="loom-scval-leaf-spacer" aria-hidden="true" />
          )}

          {node.label !== undefined && <span className="loom-scval-key">{node.label}:</span>}

          {showTypes && (
            <span className={`loom-scval-badge loom-scval-badge--${node.typeBadge}`}>
              {node.typeBadge}
            </span>
          )}

          <span
            className={`loom-scval-value ${node.truncated ? 'loom-scval-value--truncated' : ''}`.trim()}
          >
            {node.displayValue}
          </span>

          {node.utf8Preview !== undefined && (
            <span className="loom-scval-utf8" title="UTF-8 preview">
              UTF-8: &quot;{node.utf8Preview}&quot;
            </span>
          )}

          <CopyButton
            value={node.copyValue}
            label="Copy"
            copiedLabel="Copied"
            ariaLabel={`Copy ${node.label ?? node.typeBadge} value`}
            className="loom-scval-copy-btn"
          />
        </div>

        {hasChildren && isExpanded && node.children && (
          <ul role="group" className="loom-scval-group">
            {node.children.map((child) => renderNode(child, level + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className={`loom-scval-viewer ${className}`.trim()}>
      <div className="loom-scval-toolbar">
        <span className="loom-scval-toolbar-title">ScVal Inspector</span>
        <div className="loom-scval-toolbar-actions">
          <button type="button" className="loom-scval-toolbar-btn" onClick={handleExpandAll}>
            Expand All
          </button>
          <button type="button" className="loom-scval-toolbar-btn" onClick={handleCollapseAll}>
            Collapse All
          </button>
        </div>
      </div>

      <ul ref={treeRef} role="tree" aria-label="ScVal tree" className="loom-scval-tree">
        {renderNode(parsed.root, 1)}
      </ul>
    </div>
  );
}
