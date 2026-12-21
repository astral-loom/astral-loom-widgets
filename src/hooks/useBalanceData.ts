import { useCallback, useEffect, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import { useLoomData } from '../data/LoomDataProvider';

export type AccountBalance = NonNullable<Horizon.AccountResponse['balances']>[number];

export interface UseBalanceDataOptions {
  /** Stellar Ed25519 public key (`G...`, 56 chars) */
  publicKey: string;
  /** Target Stellar network preset (default: `'testnet'`) */
  network?: NetworkName;
  /** Optional Horizon URL override */
  horizonUrl?: string | undefined;
  /** Optional pre-configured Horizon.Server instance (overrides `horizonUrl`) */
  horizonServer?: Horizon.Server | undefined;
}

export interface UseBalanceDataResult {
  balances: AccountBalance[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

/**
 * Headless hook that validates a Stellar public key, fetches account balances
 * from Horizon with exponential retry, honors `LoomDataProvider` caching when
 * present, and cancels in-flight requests on prop changes or unmount.
 */
export function useBalanceData({
  publicKey,
  network = 'testnet',
  horizonUrl,
  horizonServer,
}: UseBalanceDataOptions): UseBalanceDataResult {
  const [balances, setBalances] = useState<AccountBalance[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const loomData = useLoomData();
  const cache = loomData?.cache;
  const staleTimeMs = loomData?.staleTimeMs;

  const refetch = useCallback(() => {
    if (cache && !horizonServer && publicKey) {
      cache.invalidateAccount(publicKey);
      return;
    }
    setReloadToken((n) => n + 1);
  }, [cache, horizonServer, publicKey]);

  useEffect(() => {
    if (!publicKey) {
      setBalances([]);
      setError('No Stellar public key provided.');
      setLoading(false);
      return;
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setBalances([]);
      setError('Invalid Stellar public key.');
      setLoading(false);
      return;
    }

    if (cache && !horizonServer) {
      const controller = new AbortController();
      const { signal } = controller;
      const unsubscribe = cache.subscribe<AccountBalance[]>(
        { resource: `balances@${horizonUrl ?? ''}`, publicKey, network },
        async () => {
          const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
          cancelOnAbort(server.httpClient, signal);
          const account = await withExponentialRetry(
            () => server.accounts().accountId(publicKey).call(),
            { signal },
          );
          return account.balances;
        },
        (snap) => {
          if (snap.data !== undefined) {
            setBalances(snap.data);
            setError(null);
          } else {
            setBalances([]);
            setError(snap.error ? snap.error.message : null);
          }
          setLoading(snap.isLoading);
        },
        { staleTimeMs },
      );

      return () => {
        unsubscribe();
        controller.abort();
      };
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function fetchBalances() {
      setLoading(true);
      setError(null);
      try {
        const server =
          horizonServer ?? new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
        if (!horizonServer) {
          cancelOnAbort(server.httpClient, signal);
        }
        const account = await withExponentialRetry(
          () => server.accounts().accountId(publicKey).call(),
          { signal },
        );
        if (!signal.aborted) {
          setBalances(account.balances);
        }
      } catch (err: unknown) {
        if (!signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to fetch balances');
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchBalances();

    return () => {
      controller.abort();
    };
  }, [publicKey, network, horizonUrl, horizonServer, cache, staleTimeMs, reloadToken]);

  return { balances, loading, error, refetch };
}
