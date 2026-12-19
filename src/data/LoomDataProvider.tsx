import React, { createContext, useContext, useMemo } from 'react';
import { defaultLoomCache, DEFAULT_STALE_TIME_MS } from './cache';
import type { LoomCache } from './cache';

export interface LoomDataContextValue {
  cache: LoomCache;
  staleTimeMs: number;
}

export interface LoomDataProviderProps {
  children?: React.ReactNode;
  /** Custom cache instance. Defaults to the shared cache used by `invalidateAccount()`. */
  cache?: LoomCache;
  /** How long cached data is considered fresh. Default 15000. */
  staleTimeMs?: number;
}

const LoomDataContext = createContext<LoomDataContextValue | null>(null);

export function LoomDataProvider({
  children,
  cache = defaultLoomCache,
  staleTimeMs = DEFAULT_STALE_TIME_MS,
}: LoomDataProviderProps): React.ReactElement {
  const value = useMemo(() => ({ cache, staleTimeMs }), [cache, staleTimeMs]);
  return <LoomDataContext.Provider value={value}>{children}</LoomDataContext.Provider>;
}

/** The nearest provider's cache settings, or `null` when no provider is mounted. */
export function useLoomData(): LoomDataContextValue | null {
  return useContext(LoomDataContext);
}

/** Cache helpers bound to the nearest provider (falls back to the shared default cache). */
export function useLoomInvalidate(): {
  invalidateAccount: (publicKey: string) => void;
  invalidateAll: () => void;
} {
  const cache = useContext(LoomDataContext)?.cache ?? defaultLoomCache;
  return useMemo(
    () => ({
      invalidateAccount: (publicKey: string) => cache.invalidateAccount(publicKey),
      invalidateAll: () => cache.invalidateAll(),
    }),
    [cache],
  );
}
