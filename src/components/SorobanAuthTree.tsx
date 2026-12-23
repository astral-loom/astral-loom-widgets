import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Address, xdr } from '@stellar/stellar-sdk';
import type { NetworkName } from '../network';
import { EmptyState, StatusBadge } from '../primitives';
import { formatScValSummary } from './ScValTreeViewer';
import './SorobanAuthTree.css';

export interface SorobanAuthTreeProps {
  /** Base64 XDR strings or SDK `xdr.SorobanAuthorizationEntry` objects. */
  entries: (string | xdr.SorobanAuthorizationEntry)[];
  /** Optional Stellar network context for display. */
  network?: NetworkName;
  /** Optional extra CSS class. */
  className?: string;
}

interface DecodedCredentials {
  type: 'SourceAccount' | 'Address';
  signerAddress?: string;
  nonce?: string;
  signatureExpirationLedger?: number;
}

interface DecodedInvocationNode {
  id: string;
  functionType: 'contractFn' | 'createContract' | 'createContractV2' | 'unknown';
  contractId?: string;
  functionName: string;
  args: string[];
  subInvocations: DecodedInvocationNode[];
}

interface DecodedAuthEntry {
  index: number;
  credentials: DecodedCredentials;
  rootInvocation: DecodedInvocationNode;
}

interface ParseErrorItem {
  index: number;
  message: string;
}

function decodeXdrName(raw: unknown): string {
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

function decodeCredentials(cred: xdr.SorobanCredentials): DecodedCredentials {
  if (cred.type === 'sorobanCredentialsAddress') {
    const addrCred = cred.address;
    return {
      type: 'Address',
      signerAddress: Address.fromScAddress(addrCred.address).toString(),
      nonce: addrCred.nonce.toString(),
      signatureExpirationLedger: addrCred.signatureExpirationLedger,
    };
  }
  return {
    type: 'SourceAccount',
  };
}

function decodeInvocation(inv: xdr.SorobanAuthorizedInvocation, id: string): DecodedInvocationNode {
  const fn = inv.function;
  const subs = (inv.subInvocations ?? []).map((sub, idx) =>
    decodeInvocation(sub, `${id}.sub.${idx}`),
  );

  if (fn.type === 'sorobanAuthorizedFunctionTypeContractFn') {
    const contractFn = fn.contractFn;
    const contractId = Address.fromScAddress(contractFn.contractAddress).toString();
    const functionName = decodeXdrName(contractFn.functionName);
    const args = (contractFn.args ?? []).map((arg) => formatScValSummary(arg));
    return {
      id,
      functionType: 'contractFn',
      contractId,
      functionName,
      args,
      subInvocations: subs,
    };
  }

  if (fn.type === 'sorobanAuthorizedFunctionTypeCreateContractHostFn') {
    return {
      id,
      functionType: 'createContract',
      functionName: 'create_contract',
      args: [],
      subInvocations: subs,
    };
  }

  if (fn.type === 'sorobanAuthorizedFunctionTypeCreateContractV2HostFn') {
    const v2 = fn.createContractV2HostFn;
    const args = (v2.constructorArgs ?? []).map((arg) => formatScValSummary(arg));
    return {
      id,
      functionType: 'createContractV2',
      functionName: 'create_contract_v2',
      args,
      subInvocations: subs,
    };
  }

  return {
    id,
    functionType: 'unknown',
    functionName: String((fn as { type?: string }).type ?? 'unknown'),
    args: [],
    subInvocations: subs,
  };
}

function collectExpandableInvocationIds(node: DecodedInvocationNode, out: Set<string>): void {
  if (node.subInvocations.length > 0) {
    out.add(node.id);
    for (const sub of node.subInvocations) {
      collectExpandableInvocationIds(sub, out);
    }
  }
}

/**
 * Hierarchical visualizer for Soroban `SorobanAuthorizationEntry` trees.
 * Shows credentials (`SourceAccount` vs `Address`), signer address, nonce,
 * signature expiration ledger, contract ID, function name, BigInt-safe decoded
 * arguments, and arbitrarily nested `subInvocations` with keyboard expand/collapse.
 */
export function SorobanAuthTree({
  entries,
  network,
  className = '',
}: SorobanAuthTreeProps): React.ReactElement {
  const parsed = useMemo(() => {
    const decoded: DecodedAuthEntry[] = [];
    const errors: ParseErrorItem[] = [];

    entries.forEach((entry, index) => {
      try {
        let authEntry: xdr.SorobanAuthorizationEntry;
        if (typeof entry === 'string') {
          const trimmed = entry.trim();
          if (!trimmed) {
            throw new Error('Authorization entry XDR string is empty.');
          }
          authEntry = xdr.SorobanAuthorizationEntry.fromXDR(trimmed, 'base64');
        } else if (entry && typeof entry === 'object' && 'credentials' in entry) {
          authEntry = entry;
        } else {
          throw new Error('Invalid SorobanAuthorizationEntry object.');
        }

        const credentials = decodeCredentials(authEntry.credentials);
        const rootInvocation = decodeInvocation(authEntry.rootInvocation, `entry-${index}-root`);
        decoded.push({ index, credentials, rootInvocation });
      } catch (err: unknown) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Malformed SorobanAuthorizationEntry XDR.';
        errors.push({ index, message });
      }
    });

    return { decoded, errors };
  }, [entries]);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const item of parsed.decoded) {
      initial.add(`entry-${item.index}`);
      collectExpandableInvocationIds(item.rootInvocation, initial);
    }
    return initial;
  });

  useEffect(() => {
    const next = new Set<string>();
    for (const item of parsed.decoded) {
      next.add(`entry-${item.index}`);
      collectExpandableInvocationIds(item.rootInvocation, next);
    }
    setExpandedIds(next);
  }, [parsed.decoded]);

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

  const handleItemKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLLIElement>, nodeId: string, hasChildren: boolean) => {
      if (e.target !== e.currentTarget) return;
      const isExpanded = expandedIds.has(nodeId);

      const getVisibleItems = (): HTMLLIElement[] => {
        if (!treeRef.current) return [];
        return Array.from(treeRef.current.querySelectorAll<HTMLLIElement>('[role="treeitem"]'));
      };

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (hasChildren && !isExpanded) {
          setExpandedIds((prev) => new Set(prev).add(nodeId));
        } else if (hasChildren && isExpanded) {
          const items = getVisibleItems();
          const idx = items.indexOf(e.currentTarget);
          items[idx + 1]?.focus();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (hasChildren && isExpanded) {
          setExpandedIds((prev) => {
            const next = new Set(prev);
            next.delete(nodeId);
            return next;
          });
        } else {
          const parentItem =
            e.currentTarget.parentElement?.closest<HTMLLIElement>('[role="treeitem"]');
          parentItem?.focus();
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const items = getVisibleItems();
        const idx = items.indexOf(e.currentTarget);
        items[idx + 1]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const items = getVisibleItems();
        const idx = items.indexOf(e.currentTarget);
        items[idx - 1]?.focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (hasChildren) {
          e.preventDefault();
          toggleNode(nodeId);
        }
      }
    },
    [expandedIds, toggleNode],
  );

  const renderInvocation = (node: DecodedInvocationNode, level: number): React.ReactElement => {
    const hasChildren = node.subInvocations.length > 0;
    const isExpanded = hasChildren && expandedIds.has(node.id);

    return (
      <li
        key={node.id}
        role="treeitem"
        aria-level={level}
        aria-expanded={hasChildren ? isExpanded : undefined}
        tabIndex={0}
        className="loom-auth-item"
        onKeyDown={(e) => handleItemKeyDown(e, node.id, hasChildren)}
      >
        <div className="loom-auth-invocation-card">
          <div className="loom-auth-invocation-header">
            {hasChildren ? (
              <button
                type="button"
                className="loom-auth-toggle"
                onClick={() => toggleNode(node.id)}
                aria-label={
                  isExpanded
                    ? `Collapse ${node.functionName} sub-invocations`
                    : `Expand ${node.functionName} sub-invocations`
                }
              >
                <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>
              </button>
            ) : (
              <span className="loom-auth-leaf-spacer" aria-hidden="true" />
            )}

            <span className="loom-auth-fn-name">{node.functionName}</span>
            {node.contractId && (
              <span className="loom-auth-contract-id" title={node.contractId}>
                {node.contractId}
              </span>
            )}
            {hasChildren && (
              <span className="loom-auth-sub-count">
                {node.subInvocations.length}{' '}
                {node.subInvocations.length === 1 ? 'sub-call' : 'sub-calls'}
              </span>
            )}
          </div>

          {node.args.length > 0 && (
            <div className="loom-auth-args">
              <span className="loom-auth-args-label">Args:</span>
              <ol className="loom-auth-args-list">
                {node.args.map((arg, argIdx) => (
                  <li key={`${node.id}-arg-${argIdx}`} className="loom-auth-arg-item">
                    {arg}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {hasChildren && isExpanded && (
          <ul role="group" className="loom-auth-group">
            {node.subInvocations.map((sub) => renderInvocation(sub, level + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className={`loom-auth-tree ${className}`.trim()}>
      <div className="loom-auth-tree-header">
        <span className="loom-auth-tree-title">Soroban Authorization Tree</span>
        {network && <StatusBadge variant="accent">{network}</StatusBadge>}
      </div>

      {parsed.errors.length > 0 && (
        <div role="alert" className="loom-auth-error">
          {parsed.errors.map((err) => (
            <div key={`err-${err.index}`}>
              Entry #{err.index + 1}: {err.message}
            </div>
          ))}
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState
          title="No authorization entries"
          message="This transaction does not require any Soroban authorization entries."
        />
      ) : (
        parsed.decoded.length > 0 && (
          <ul
            ref={treeRef}
            role="tree"
            aria-label="Soroban authorization entries"
            className="loom-auth-root"
          >
            {parsed.decoded.map((entry) => {
              const entryNodeId = `entry-${entry.index}`;
              const isExpanded = expandedIds.has(entryNodeId);

              return (
                <li
                  key={entryNodeId}
                  role="treeitem"
                  aria-level={1}
                  aria-expanded={isExpanded}
                  tabIndex={0}
                  className="loom-auth-entry-item"
                  onKeyDown={(e) => handleItemKeyDown(e, entryNodeId, true)}
                >
                  <div className="loom-auth-entry-header">
                    <button
                      type="button"
                      className="loom-auth-toggle"
                      onClick={() => toggleNode(entryNodeId)}
                      aria-label={
                        isExpanded
                          ? `Collapse authorization entry ${entry.index + 1}`
                          : `Expand authorization entry ${entry.index + 1}`
                      }
                    >
                      <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>
                    </button>

                    <StatusBadge
                      variant={entry.credentials.type === 'Address' ? 'accent' : 'neutral'}
                    >
                      {entry.credentials.type}
                    </StatusBadge>

                    {entry.credentials.signerAddress && (
                      <span className="loom-auth-signer" title={entry.credentials.signerAddress}>
                        {entry.credentials.signerAddress}
                      </span>
                    )}

                    {entry.credentials.nonce !== undefined && (
                      <span className="loom-auth-meta">
                        Nonce: <code>{entry.credentials.nonce}</code>
                      </span>
                    )}

                    {entry.credentials.signatureExpirationLedger !== undefined && (
                      <span className="loom-auth-meta">
                        Expires ledger: <code>{entry.credentials.signatureExpirationLedger}</code>
                      </span>
                    )}
                  </div>

                  {isExpanded && (
                    <ul role="group" className="loom-auth-group">
                      {renderInvocation(entry.rootInvocation, 2)}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )
      )}
    </div>
  );
}
