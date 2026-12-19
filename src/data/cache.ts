import type { NetworkName } from '../network';

export const DEFAULT_STALE_TIME_MS = 15000;

export interface CacheSnapshot<T = unknown> {
  /** Last successfully fetched value. Retained while revalidating or after a failed refresh. */
  data: T | undefined;
  /** Error from the latest fetch attempt, cleared on success. */
  error: Error | undefined;
  /** True only while a fetch is running and there is no data yet. */
  isLoading: boolean;
  /** True while any fetch is running, including background revalidation. */
  isValidating: boolean;
}

export interface CacheKeyParts {
  resource: string;
  publicKey: string;
  network: NetworkName;
}

export type CacheListener<T = unknown> = (snapshot: CacheSnapshot<T>) => void;

export interface SubscribeOptions {
  /** Age in ms after which cached data is revalidated on subscribe. Default 15000. */
  staleTimeMs?: number | undefined;
}

interface Entry {
  publicKey: string;
  hasData: boolean;
  data: unknown;
  error: Error | undefined;
  updatedAt: number;
  inflight: Promise<void> | undefined;
  /** Set by invalidation while a request is running: refetch once it settles. */
  dirty: boolean;
  fetcher: (() => Promise<unknown>) | undefined;
  listeners: Set<CacheListener>;
}

export function makeCacheKey({ resource, publicKey, network }: CacheKeyParts): string {
  return JSON.stringify([resource, publicKey, network]);
}

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error('Request failed');
}

export interface LoomCache {
  readonly staleTimeMs: number;
  /**
   * Subscribe to a cache key. Registers the fetcher, fetches if there is no data or
   * the data is stale (sharing any in-flight request), and returns an unsubscribe function.
   */
  subscribe<T>(
    parts: CacheKeyParts,
    fetcher: () => Promise<T>,
    listener: CacheListener<T>,
    options?: SubscribeOptions,
  ): () => void;
  /** Current snapshot for a key, if any. */
  peek<T>(parts: CacheKeyParts): CacheSnapshot<T> | undefined;
  /** Mark an account's entries stale and revalidate those in use in the background. */
  invalidateAccount(publicKey: string): void;
  /** Mark every entry stale and revalidate those in use in the background. */
  invalidateAll(): void;
  /** Drop all entries. In-flight requests still settle but are discarded. */
  clear(): void;
}

export function createLoomCache({
  staleTimeMs = DEFAULT_STALE_TIME_MS,
}: { staleTimeMs?: number } = {}): LoomCache {
  let entries = new Map<string, Entry>();

  const snapshot = (entry: Entry): CacheSnapshot => ({
    data: entry.hasData ? entry.data : undefined,
    error: entry.error,
    isLoading: !entry.hasData && entry.inflight !== undefined,
    isValidating: entry.inflight !== undefined,
  });

  const emit = (entry: Entry) => {
    const snap = snapshot(entry);
    for (const listener of [...entry.listeners]) listener(snap);
  };

  const run = (entry: Entry, owner: Map<string, Entry>) => {
    if (entry.inflight || !entry.fetcher) return;
    entry.dirty = false;
    let promise: Promise<unknown>;
    try {
      promise = entry.fetcher();
    } catch (err) {
      promise = Promise.reject(err);
    }
    entry.inflight = promise
      .then(
        (data) => {
          entry.data = data;
          entry.hasData = true;
          entry.error = undefined;
          entry.updatedAt = Date.now();
        },
        (err: unknown) => {
          entry.error = toError(err);
        },
      )
      .then(() => {
        entry.inflight = undefined;
        if (owner !== entries) return; // cleared meanwhile
        if (entry.dirty && entry.listeners.size > 0) run(entry, owner);
        else emit(entry);
      });
    emit(entry);
  };

  const getEntry = (key: string, publicKey: string): Entry => {
    let entry = entries.get(key);
    if (!entry) {
      entry = {
        publicKey,
        hasData: false,
        data: undefined,
        error: undefined,
        updatedAt: 0,
        inflight: undefined,
        dirty: false,
        fetcher: undefined,
        listeners: new Set(),
      };
      entries.set(key, entry);
    }
    return entry;
  };

  const invalidate = (match: (entry: Entry) => boolean) => {
    for (const entry of entries.values()) {
      if (!match(entry)) continue;
      entry.updatedAt = 0;
      if (entry.listeners.size === 0) continue;
      if (entry.inflight) entry.dirty = true;
      else run(entry, entries);
    }
  };

  return {
    staleTimeMs,
    subscribe(parts, fetcher, listener, options) {
      const key = makeCacheKey(parts);
      const entry = getEntry(key, parts.publicKey);
      const ttl = options?.staleTimeMs ?? staleTimeMs;
      const typed = listener as CacheListener;
      entry.fetcher = fetcher;
      entry.listeners.add(typed);
      typed(snapshot(entry));
      if (!entry.inflight && (!entry.hasData || Date.now() - entry.updatedAt >= ttl)) {
        run(entry, entries);
      }
      return () => {
        entry.listeners.delete(typed);
      };
    },
    peek<T>(parts: CacheKeyParts) {
      const entry = entries.get(makeCacheKey(parts));
      return entry ? (snapshot(entry) as CacheSnapshot<T>) : undefined;
    },
    invalidateAccount(publicKey) {
      invalidate((entry) => entry.publicKey === publicKey);
    },
    invalidateAll() {
      invalidate(() => true);
    },
    clear() {
      entries = new Map();
    },
  };
}

/** Shared cache used by `<LoomDataProvider />` unless one is passed in. */
export const defaultLoomCache: LoomCache = createLoomCache();

export function invalidateAccount(publicKey: string): void {
  defaultLoomCache.invalidateAccount(publicKey);
}

export function invalidateAll(): void {
  defaultLoomCache.invalidateAll();
}
