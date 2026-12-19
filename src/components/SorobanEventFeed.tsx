import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { StrKey, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { EmptyState, Skeleton, StatusBadge, TruncatedKey } from '../primitives';
import './SorobanEventFeed.css';

export interface SorobanEventFeedProps {
  contractId?: string;
  contractIds?: string[];
  network?: NetworkName;
  rpcUrl?: string;
  startLedger?: number;
  pollIntervalMs?: number;
  topicFilter?: string;
  maxEvents?: number;
  className?: string;
}

export interface DecodedSorobanEvent {
  id: string;
  ledger: number;
  ledgerClosedAt: string;
  contractId: string;
  txHash?: string;
  topics: unknown[];
  topicLabels: string[];
  payload: unknown;
}

export function formatBigIntSafe(value: unknown): string {
  return JSON.stringify(value, (_key, val) => (typeof val === 'bigint' ? val.toString() : val), 2);
}

function safeDecodeScVal(val: unknown): unknown {
  if (val instanceof xdr.ScVal || (val && typeof val === 'object' && 'switch' in val)) {
    try {
      return scValToNative(val as unknown as xdr.ScVal);
    } catch {
      return String(val);
    }
  }
  return val;
}

function toTopicLabel(decoded: unknown): string {
  if (typeof decoded === 'string') return decoded;
  if (typeof decoded === 'bigint' || typeof decoded === 'number' || typeof decoded === 'boolean') {
    return String(decoded);
  }
  return formatBigIntSafe(decoded);
}

function extractContractId(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (raw && typeof raw === 'object' && 'contractId' in raw) {
    const fn = (raw as { contractId?: () => string }).contractId;
    if (typeof fn === 'function') {
      return fn.call(raw);
    }
  }
  return '';
}

function decodeEvent(raw: rpc.Api.EventResponse): DecodedSorobanEvent {
  const rawTopics = Array.isArray(raw.topic) ? raw.topic : [];
  const topics = rawTopics.map((t) => safeDecodeScVal(t));
  const topicLabels = topics.map(toTopicLabel);
  const payload = safeDecodeScVal(raw.value);

  return {
    id: raw.id,
    ledger: raw.ledger,
    ledgerClosedAt: raw.ledgerClosedAt ?? '',
    contractId: extractContractId(raw.contractId),
    txHash: raw.txHash,
    topics,
    topicLabels,
    payload,
  };
}

export function SorobanEventFeed({
  contractId,
  contractIds,
  network = 'testnet',
  rpcUrl,
  startLedger,
  pollIntervalMs = 5000,
  topicFilter = '',
  maxEvents = 100,
  className = '',
}: SorobanEventFeedProps): React.ReactElement {
  const [events, setEvents] = useState<DecodedSorobanEvent[]>([]);
  const [paused, setPaused] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>(topicFilter);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const searchId = useId();
  const seenIdsRef = useRef<Set<string>>(new Set());
  const cursorLedgerRef = useRef<number | undefined>(startLedger);

  useEffect(() => {
    setSearchQuery(topicFilter);
  }, [topicFilter]);

  const normalizedContractIds = useMemo(() => {
    const list =
      contractIds && contractIds.length > 0 ? contractIds : contractId ? [contractId] : [];
    return list.map((id) => id.trim()).filter((id) => id.length > 0);
  }, [contractId, contractIds]);

  const contractKey = normalizedContractIds.join(',');

  const validationError = useMemo(() => {
    if (normalizedContractIds.length === 0) {
      return 'At least one Soroban contract ID is required.';
    }
    const invalid = normalizedContractIds.filter((id) => !StrKey.isValidContract(id));
    if (invalid.length > 0) {
      return `Invalid Soroban contract ID(s): ${invalid.join(', ')}`;
    }
    return null;
  }, [normalizedContractIds]);

  useEffect(() => {
    seenIdsRef.current.clear();
    cursorLedgerRef.current = startLedger;
    setEvents([]);
    setExpandedIds({});
    setError(null);
  }, [contractKey, network, rpcUrl, startLedger]);

  useEffect(() => {
    if (validationError || paused) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const preset = NETWORK_PRESETS[network];
    const server = new rpc.Server(rpcUrl ?? preset.rpcUrl);
    const ids = contractKey.split(',').filter(Boolean);
    const effectiveInterval = Math.max(250, pollIntervalMs);
    const effectiveMax = Math.max(1, maxEvents);

    async function pollOnce(isInitial: boolean) {
      if (cancelled) return;
      if (isInitial) setLoading(true);

      try {
        let queryStartLedger = cursorLedgerRef.current;
        if (queryStartLedger === undefined) {
          const latest = await server.getLatestLedger();
          if (cancelled) return;
          queryStartLedger = Math.max(1, latest.sequence - 100);
          cursorLedgerRef.current = queryStartLedger;
        }

        const response = await server.getEvents({
          startLedger: queryStartLedger,
          filters: [
            {
              type: 'contract',
              contractIds: ids,
            },
          ],
          limit: effectiveMax,
        });

        if (cancelled) return;

        const incoming = Array.isArray(response.events) ? response.events : [];
        const fresh: DecodedSorobanEvent[] = [];

        for (const rawEvent of incoming) {
          if (!seenIdsRef.current.has(rawEvent.id)) {
            seenIdsRef.current.add(rawEvent.id);
            fresh.push(decodeEvent(rawEvent));
          }
          if (
            typeof rawEvent.ledger === 'number' &&
            (cursorLedgerRef.current === undefined || rawEvent.ledger >= cursorLedgerRef.current)
          ) {
            cursorLedgerRef.current = rawEvent.ledger;
          }
        }

        if (
          typeof response.latestLedger === 'number' &&
          incoming.length === 0 &&
          (cursorLedgerRef.current === undefined || response.latestLedger > cursorLedgerRef.current)
        ) {
          cursorLedgerRef.current = response.latestLedger;
        }

        setError(null);
        if (fresh.length > 0) {
          setEvents((prev) => {
            const merged = [...fresh.reverse(), ...prev];
            if (merged.length > effectiveMax) {
              const kept = merged.slice(0, effectiveMax);
              seenIdsRef.current = new Set(kept.map((item) => item.id));
              return kept;
            }
            return merged;
          });
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : 'Failed to fetch Soroban contract events';
          setError(msg);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          timerId = setTimeout(() => {
            void pollOnce(false);
          }, effectiveInterval);
        }
      }
    }

    void pollOnce(true);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };
  }, [validationError, paused, contractKey, network, rpcUrl, pollIntervalMs, maxEvents]);

  const filteredEvents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return events;
    return events.filter(
      (evt) =>
        evt.topicLabels.some((label) => label.toLowerCase().includes(query)) ||
        evt.contractId.toLowerCase().includes(query),
    );
  }, [events, searchQuery]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className={`loom-event-feed ${className}`.trim()}>
      <div className="loom-event-feed-header">
        <div className="loom-event-feed-title-row">
          <h3>Soroban Event Feed</h3>
          <StatusBadge variant="accent">{network}</StatusBadge>
          <StatusBadge variant={paused ? 'neutral' : 'success'}>
            {paused ? 'Paused' : 'Live'}
          </StatusBadge>
        </div>

        <button
          type="button"
          className="loom-event-feed-toggle"
          aria-pressed={paused}
          disabled={Boolean(validationError)}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
      </div>

      <div className="loom-event-feed-search-row">
        <label htmlFor={searchId} className="loom-event-feed-search-label">
          Filter by topic
        </label>
        <input
          id={searchId}
          type="search"
          className="loom-event-feed-search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search topics (e.g., transfer, mint, swap)..."
          aria-label="Filter events by topic"
        />
      </div>

      {validationError && (
        <EmptyState variant="error" className="loom-event-feed-error">
          {validationError}
        </EmptyState>
      )}

      {!validationError && error && (
        <EmptyState variant="error" className="loom-event-feed-error">
          {error}
        </EmptyState>
      )}

      {!validationError && loading && events.length === 0 && (
        <Skeleton as="p" label="Polling Soroban events..." className="loom-event-feed-status" />
      )}

      {!validationError && !loading && !error && filteredEvents.length === 0 && (
        <EmptyState className="loom-event-feed-empty">
          {events.length === 0
            ? 'No contract events observed yet.'
            : 'No events match the current topic filter.'}
        </EmptyState>
      )}

      {!validationError && filteredEvents.length > 0 && (
        <ul className="loom-event-feed-list" aria-live="polite">
          {filteredEvents.map((evt) => {
            const isExpanded = Boolean(expandedIds[evt.id]);
            return (
              <li key={evt.id} className="loom-event-feed-item">
                <div className="loom-event-feed-item-top">
                  <div className="loom-event-feed-topics">
                    {evt.topicLabels.map((label, idx) => (
                      <StatusBadge key={`${evt.id}-t-${idx}`} variant="accent">
                        {label}
                      </StatusBadge>
                    ))}
                  </div>
                  <div className="loom-event-feed-meta">
                    <span className="loom-event-feed-ledger">Ledger #{evt.ledger}</span>
                    {evt.contractId && (
                      <TruncatedKey value={evt.contractId} className="loom-event-feed-contract" />
                    )}
                    <button
                      type="button"
                      className="loom-event-feed-expand"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpand(evt.id)}
                    >
                      {isExpanded ? 'Hide payload' : 'View payload'}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <pre className="loom-event-feed-payload">
                    {formatBigIntSafe({
                      id: evt.id,
                      ledger: evt.ledger,
                      ledgerClosedAt: evt.ledgerClosedAt,
                      contractId: evt.contractId,
                      txHash: evt.txHash,
                      topics: evt.topics,
                      value: evt.payload,
                    })}
                  </pre>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
