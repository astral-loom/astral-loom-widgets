import React, { useMemo, useState } from 'react';
import { rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import './ContractFootprintDiff.css';

export interface ContractFootprintDiffProps {
  simulation: rpc.Api.SimulateTransactionSuccessResponse;
  className?: string;
}

type Tab = 'readOnly' | 'readWrite' | 'changes';

function safeString(value: unknown): string {
  try {
    return (
      JSON.stringify(
        value,
        (_key, item) => (typeof item === 'bigint' ? item.toString() : item),
        2,
      ) ?? String(value)
    );
  } catch {
    return String(value);
  }
}

function decodeKey(key: xdr.LedgerKey): { durability: string; preview: string } {
  let durability = 'Ledger';
  let preview: string;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((key as any).switch().name === 'contractData') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = (key as any).contractData();
      durability = data.durability().name;
      const native = scValToNative(data.key());
      preview = `Contract data key: ${safeString(native)}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } else if ((key as any).switch().name === 'contractCode') {
      durability = 'WasmCode';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      preview = `Contract code: ${BufferLike((key as any).contractCode().hash())}`;
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      preview = `${(key as any).switch().name}: ${safeString(key.toXDR('base64'))}`;
    }
  } catch {
    preview = safeString(key.toXDR('base64'));
  }
  const normalized = durability.toLowerCase();
  durability = normalized.includes('persistent')
    ? 'Persistent'
    : normalized.includes('temporary')
      ? 'Temporary'
      : normalized.includes('instance')
        ? 'Instance'
        : durability;
  return { durability, preview };
}

function BufferLike(value: Uint8Array): string {
  return Array.from(value)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

function changePreview(change: unknown): string {
  const item = change as {
    type?: unknown;
    state?: unknown;
    key?: unknown;
    before?: unknown;
    after?: unknown;
    toXDR?: (format: string) => string;
  };
  if (item && typeof item === 'object') {
    const parts = [item.type, item.state, item.key, item.before, item.after].filter(
      (part) => part !== undefined,
    );
    if (parts.length) return safeString(parts);
    if (typeof item.toXDR === 'function') return item.toXDR('base64');
  }
  return safeString(change);
}

export function ContractFootprintDiff({
  simulation,
  className = '',
}: ContractFootprintDiffProps): React.ReactElement {
  const [tab, setTab] = useState<Tab>('readOnly');
  const footprint = simulation.transactionData.getFootprint();
  const readOnly = useMemo(() => footprint.readOnly.map(decodeKey), [footprint]);
  const readWrite = useMemo(() => footprint.readWrite.map(decodeKey), [footprint]);
  const changes = (simulation as unknown as { stateChanges?: unknown[] }).stateChanges ?? [];
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'readOnly', label: `Read-Only Keys (${readOnly.length})` },
    { id: 'readWrite', label: `Read-Write Keys (${readWrite.length})` },
    { id: 'changes', label: `State Changes (${changes.length})` },
  ];
  const entries = tab === 'readOnly' ? readOnly : tab === 'readWrite' ? readWrite : [];

  return (
    <section className={`loom-footprint-diff ${className}`.trim()} aria-label="Contract footprint">
      <div className="loom-footprint-tabs" role="tablist" aria-label="Footprint views">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`footprint-tab-${item.id}`}
            aria-controls="footprint-panel"
            aria-selected={tab === item.id}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div id="footprint-panel" role="tabpanel" aria-labelledby={`footprint-tab-${tab}`}>
        {tab === 'changes' ? (
          changes.length ? (
            <ul>
              {changes.map((change: unknown, index: number) => (
                <li key={index}>
                  <pre>{changePreview(change)}</pre>
                </li>
              ))}
            </ul>
          ) : (
            <p className="loom-footprint-empty">
              No state changes were reported by this simulation.
            </p>
          )
        ) : entries.length ? (
          <ul>
            {entries.map((entry: { durability: string; preview: string }, index: number) => (
              <li key={index}>
                <span className="loom-footprint-durability">{entry.durability}</span>
                <code>{entry.preview}</code>
              </li>
            ))}
          </ul>
        ) : (
          <p className="loom-footprint-empty">
            {tab === 'readOnly'
              ? 'No read-only ledger keys were accessed.'
              : 'No read-write keys. This read-only call did not mutate storage.'}
          </p>
        )}
      </div>
    </section>
  );
}
