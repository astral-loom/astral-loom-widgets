import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useEffect, useId, useMemo, useState } from 'react';
import { Address, StrKey, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { EmptyState, truncateKey } from '../primitives';
import './SorobanStorageViewer.css';

export type SorobanStorageDurability = 'instance' | 'persistent' | 'temporary';

export interface SorobanStorageKey {
  label?: string;
  key: string;
  durability: SorobanStorageDurability;
}

export interface SorobanStorageViewerProps {
  contractId: string;
  network?: NetworkName;
  rpcUrl?: string;
  keys?: SorobanStorageKey[];
  className?: string;
}

// Stellar closes a ledger about every 5 seconds.
const SECONDS_PER_LEDGER = 5;
const LEDGERS_PER_DAY = 86_400 / SECONDS_PER_LEDGER;
// The bar is scaled against roughly 30 days of remaining life.
const TTL_BAR_FULL_LEDGERS = LEDGERS_PER_DAY * 30;
const TTL_RED_LEDGERS = LEDGERS_PER_DAY;
const TTL_AMBER_LEDGERS = LEDGERS_PER_DAY * 7;

type TtlLevel = 'ok' | 'warning' | 'critical' | 'expired' | 'unknown';

interface InstanceEntry {
  keyText: string;
  valueText: string;
}

interface EntryView {
  id: string;
  label: string;
  durability: SorobanStorageDurability;
  found: boolean;
  valueText: string | null;
  instanceEntries: InstanceEntry[] | null;
  remainingLedgers: number | null;
  liveUntilLedgerSeq: number | null;
  ttlLevel: TtlLevel;
}

function formatValue(value: unknown): string {
  const text = JSON.stringify(
    value,
    (_key, val: unknown) => {
      if (typeof val === 'bigint') return val.toString();
      if (val instanceof Uint8Array) {
        return `0x${Array.from(val, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
      }
      if (val instanceof Map) {
        return Object.fromEntries(
          Array.from(val.entries(), ([mapKey, mapValue]) => [String(mapKey), mapValue]),
        );
      }
      return val;
    },
    2,
  );
  return text ?? String(value);
}

function decodeScVal(scVal: xdr.ScVal): string {
  try {
    return formatValue(scValToNative(scVal));
  } catch {
    return scVal.toXdr('base64');
  }
}

/**
 * Plain text is read as a symbol when it fits one, as an address when it is a
 * Stellar G or C address, and as a string otherwise. Typed prefixes such as
 * `symbol:`, `string:`, `address:`, `u32:` and `i128:` force the type, the
 * same convention SorobanContractUI uses for its arguments.
 */
function encodeKey(raw: string): xdr.ScVal {
  const trimmed = raw.trim();
  const prefixMatch = trimmed.match(
    /^(address|symbol|string|bool|u32|i32|u64|i64|u128|i128|void):(.*)$/,
  );
  if (prefixMatch) {
    const type = prefixMatch[1];
    const val = prefixMatch[2] ?? '';
    if (type === 'address') return new Address(val).toScVal();
    if (type === 'void') return xdr.ScVal.scvVoid();
    if (type === 'bool') return nativeToScVal(val === 'true', { type: 'bool' });
    if (type === 'u32' || type === 'i32') return nativeToScVal(Number(val), { type });
    if (type === 'u64' || type === 'i64' || type === 'u128' || type === 'i128') {
      return nativeToScVal(BigInt(val), { type });
    }
    if (type === 'symbol') return nativeToScVal(val, { type: 'symbol' });
    return nativeToScVal(val, { type: 'string' });
  }
  if (StrKey.isValidEd25519PublicKey(trimmed) || StrKey.isValidContract(trimmed)) {
    return new Address(trimmed).toScVal();
  }
  if (/^[A-Za-z0-9_]{1,32}$/.test(trimmed)) {
    return nativeToScVal(trimmed, { type: 'symbol' });
  }
  return nativeToScVal(trimmed, { type: 'string' });
}

function specId(spec: SorobanStorageKey): string {
  return spec.durability === 'instance' ? 'instance' : `${spec.durability}:${spec.key.trim()}`;
}

function specLabel(spec: SorobanStorageKey): string {
  if (spec.label?.trim()) return spec.label.trim();
  return spec.durability === 'instance' ? 'Instance storage' : spec.key.trim();
}

function buildLedgerKey(contractId: string, spec: SorobanStorageKey): xdr.LedgerKey {
  const isInstance = spec.durability === 'instance';
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: Address.fromString(contractId).toScAddress(),
      key: isInstance ? xdr.ScVal.scvLedgerKeyContractInstance() : encodeKey(spec.key),
      durability:
        spec.durability === 'temporary'
          ? xdr.ContractDataDurability.temporary
          : xdr.ContractDataDurability.persistent,
    }),
  );
}

function ttlLevel(remaining: number | null): TtlLevel {
  if (remaining === null) return 'unknown';
  if (remaining <= 0) return 'expired';
  if (remaining <= TTL_RED_LEDGERS) return 'critical';
  if (remaining <= TTL_AMBER_LEDGERS) return 'warning';
  return 'ok';
}

function formatDays(remaining: number): string {
  const days = (remaining * SECONDS_PER_LEDGER) / 86_400;
  if (days < 0.1) return 'less than 0.1 days';
  return `about ${days.toFixed(1)} days`;
}

function toEntryView(
  spec: SorobanStorageKey,
  entry: rpc.Api.LedgerEntryResult | undefined,
  latestLedger: number,
): EntryView {
  const base: EntryView = {
    id: specId(spec),
    label: specLabel(spec),
    durability: spec.durability,
    found: false,
    valueText: null,
    instanceEntries: null,
    remainingLedgers: null,
    liveUntilLedgerSeq: null,
    ttlLevel: 'unknown',
  };
  if (!entry || entry.val.type !== 'contractData') return base;

  const remaining =
    entry.liveUntilLedgerSeq === undefined ? null : entry.liveUntilLedgerSeq - latestLedger;
  const scVal = entry.val.contractData.val;

  let instanceEntries: InstanceEntry[] | null = null;
  let valueText: string | null = null;
  if (scVal.type === 'scvContractInstance') {
    instanceEntries = (scVal.instance.storage ?? []).map((mapEntry) => ({
      keyText: decodeScVal(mapEntry.key),
      valueText: decodeScVal(mapEntry.val),
    }));
  } else {
    valueText = decodeScVal(scVal);
  }

  return {
    ...base,
    found: true,
    valueText,
    instanceEntries,
    remainingLedgers: remaining,
    liveUntilLedgerSeq: entry.liveUntilLedgerSeq ?? null,
    ttlLevel: ttlLevel(remaining),
  };
}

export function SorobanStorageViewer({
  contractId,
  network = 'testnet',
  rpcUrl,
  keys,
  className = '',
}: SorobanStorageViewerProps): React.ReactElement {
  const [entries, setEntries] = useState<EntryView[]>([]);
  const [latestLedger, setLatestLedger] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookupKey, setLookupKey] = useState('');
  const [lookupDurability, setLookupDurability] = useState<SorobanStorageDurability>('persistent');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [extra, setExtra] = useState<{ owner: string; specs: SorobanStorageKey[] }>({
    owner: '',
    specs: [],
  });

  const lookupInputId = useId();
  const durabilitySelectId = useId();
  const isValidContract = StrKey.isValidContract(contractId);
  const presetSignature = JSON.stringify(keys ?? []);
  const owner = `${contractId}|${network}|${rpcUrl ?? ''}|${presetSignature}`;

  const specs = useMemo<SorobanStorageKey[]>(() => {
    const presets = (JSON.parse(presetSignature) as SorobanStorageKey[]).filter(
      (spec) => spec.durability === 'instance' || spec.key.trim() !== '',
    );
    const seen = new Set<string>();
    const merged: SorobanStorageKey[] = [];
    const candidates: SorobanStorageKey[] = [
      ...(presets.some((spec) => spec.durability === 'instance')
        ? []
        : [{ key: '', durability: 'instance' as const }]),
      ...presets,
      ...(extra.owner === owner ? extra.specs : []),
    ];
    for (const spec of candidates) {
      const id = specId(spec);
      if (!seen.has(id)) {
        seen.add(id);
        merged.push(spec);
      }
    }
    return merged;
  }, [presetSignature, extra, owner]);

  useEffect(() => {
    if (!isValidContract) {
      setEntries([]);
      setLatestLedger(null);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const ledgerKeys = specs.map((spec) => buildLedgerKey(contractId, spec));
        const server = new rpc.Server(rpcUrl ?? NETWORK_PRESETS[network].rpcUrl);
        cancelOnAbort(server.httpClient, signal);
        const response = await withExponentialRetry(() => server.getLedgerEntries(...ledgerKeys), {
          signal,
        });
        if (signal.aborted) return;

        const byKey = new Map(
          (response.entries ?? []).map((entry) => [entry.key.toXdr('base64'), entry]),
        );
        setLatestLedger(response.latestLedger);
        setEntries(
          specs.map((spec, index) => {
            const ledgerKey = ledgerKeys[index];
            const entry = ledgerKey ? byKey.get(ledgerKey.toXdr('base64')) : undefined;
            return toEntryView(spec, entry, response.latestLedger);
          }),
        );
      } catch (err: unknown) {
        if (!signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to load contract storage.');
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [contractId, network, rpcUrl, specs, isValidContract, refreshCount]);

  const submitLookup = (event: React.FormEvent) => {
    event.preventDefault();
    const key = lookupKey.trim();
    if (lookupDurability !== 'instance' && !key) {
      setLookupError('Enter a storage key to look up.');
      return;
    }
    try {
      if (lookupDurability !== 'instance') encodeKey(key);
    } catch {
      setLookupError('That key could not be encoded. Check the value and its type prefix.');
      return;
    }
    setLookupError(null);
    const spec: SorobanStorageKey = { key, durability: lookupDurability };
    if (specs.some((existing) => specId(existing) === specId(spec))) {
      setRefreshCount((count) => count + 1);
      return;
    }
    setExtra((current) => ({
      owner,
      specs: [...(current.owner === owner ? current.specs : []), spec],
    }));
    setLookupKey('');
  };

  if (!isValidContract) {
    return (
      <EmptyState
        variant="error"
        className={`soroban-storage-viewer loom-storage-viewer ${className}`.trim()}
      >
        <h3>Invalid Soroban Contract ID</h3>
        <p className="loom-storage-error">
          Expected a valid 56-character C-prefixed Soroban contract StrKey.
        </p>
      </EmptyState>
    );
  }

  return (
    <section
      className={`soroban-storage-viewer loom-storage-viewer ${className}`.trim()}
      aria-label="Soroban contract storage"
    >
      <div className="loom-storage-header">
        <h3>Contract Storage: {truncateKey(contractId, 8, 8, 20)}</h3>
        <button
          type="button"
          className="loom-storage-refresh"
          onClick={() => setRefreshCount((count) => count + 1)}
          disabled={loading}
        >
          Refresh
        </button>
      </div>
      <p className="loom-storage-meta">
        {network}
        {latestLedger !== null ? ` · latest ledger ${latestLedger.toLocaleString()}` : ''}
      </p>

      <form className="loom-storage-lookup" onSubmit={submitLookup}>
        <div className="loom-storage-field">
          <label htmlFor={lookupInputId}>Storage key</label>
          <input
            id={lookupInputId}
            type="text"
            value={lookupKey}
            onChange={(event) => setLookupKey(event.target.value)}
            placeholder="e.g. balance, symbol:balance, address:G..."
            aria-describedby={`${lookupInputId}-hint`}
          />
          <span id={`${lookupInputId}-hint`} className="loom-storage-hint">
            Plain text is read as a symbol. Use a prefix like symbol:, string:, address: or i128: to
            force a type.
          </span>
        </div>
        <div className="loom-storage-field">
          <label htmlFor={durabilitySelectId}>Durability</label>
          <select
            id={durabilitySelectId}
            value={lookupDurability}
            onChange={(event) =>
              setLookupDurability(event.target.value as SorobanStorageDurability)
            }
          >
            <option value="instance">Instance</option>
            <option value="persistent">Persistent</option>
            <option value="temporary">Temporary</option>
          </select>
        </div>
        <button type="submit" className="loom-storage-submit" disabled={loading}>
          Look up
        </button>
      </form>
      {lookupError && (
        <EmptyState variant="error" className="loom-storage-error">
          {lookupError}
        </EmptyState>
      )}

      {loading && (
        <p role="status" className="loom-storage-status">
          Loading contract storage...
        </p>
      )}
      {error && (
        <EmptyState variant="error" className="loom-storage-error">
          {error}
        </EmptyState>
      )}

      {!loading && !error && (
        <ul className="loom-storage-list">
          {entries.map((entry) => {
            const remaining = entry.remainingLedgers;
            const percent =
              remaining === null
                ? 0
                : Math.min(100, Math.max(0, (remaining / TTL_BAR_FULL_LEDGERS) * 100));
            return (
              <li key={entry.id} className="loom-storage-entry">
                <div className="loom-storage-entry-head">
                  <strong>{entry.label}</strong>
                  <span className="loom-storage-durability">{entry.durability}</span>
                </div>

                {!entry.found && (
                  <p className="loom-storage-missing">
                    Not found. This entry may be missing, expired, or archived.
                  </p>
                )}

                {entry.found && entry.instanceEntries !== null && (
                  <>
                    {entry.instanceEntries.length === 0 ? (
                      <p className="loom-storage-missing">Instance storage is empty.</p>
                    ) : (
                      <dl className="loom-storage-instance-map">
                        {entry.instanceEntries.map((mapEntry, index) => (
                          <div key={`${mapEntry.keyText}-${index}`}>
                            <dt>{mapEntry.keyText}</dt>
                            <dd>
                              <pre>{mapEntry.valueText}</pre>
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </>
                )}

                {entry.found && entry.valueText !== null && (
                  <pre className="loom-storage-value">{entry.valueText}</pre>
                )}

                {entry.found && remaining !== null && (
                  <div className={`loom-storage-ttl loom-storage-ttl--${entry.ttlLevel}`}>
                    <div
                      className="loom-storage-ttl-bar"
                      role="progressbar"
                      aria-label={`Time to live for ${entry.label}`}
                      aria-valuemin={0}
                      aria-valuemax={TTL_BAR_FULL_LEDGERS}
                      aria-valuenow={Math.min(Math.max(remaining, 0), TTL_BAR_FULL_LEDGERS)}
                      aria-valuetext={`${remaining.toLocaleString()} ledgers remaining, ${formatDays(remaining)} until archival`}
                    >
                      <span
                        ref={(node) => {
                          if (node) node.style.width = `${percent}%`;
                        }}
                      />
                    </div>
                    <p>
                      {remaining <= 0
                        ? 'Expired. This entry is past its live-until ledger and may be archived.'
                        : `${remaining.toLocaleString()} ledgers remaining (${formatDays(remaining)} until archival)`}
                      {entry.liveUntilLedgerSeq !== null
                        ? ` · live until ledger ${entry.liveUntilLedgerSeq.toLocaleString()}`
                        : ''}
                      {entry.ttlLevel === 'critical' && remaining > 0
                        ? ' · expires within about a day'
                        : ''}
                      {entry.ttlLevel === 'warning' ? ' · expires within about a week' : ''}
                    </p>
                  </div>
                )}

                {entry.found && remaining === null && (
                  <p className="loom-storage-missing">No TTL reported for this entry.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
