import { useCallback, useEffect, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import { STELLAR_DECIMALS, formatStellarAmount } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import { useLoomData } from '../data/LoomDataProvider';

export interface TransactionHistoryRecord {
  id: string;
  date: string;
  type: string;
  direction: 'in' | 'out' | 'neutral';
  amount: string;
  asset: string;
  counterparty: string;
}

interface RawOperationRecord {
  id: string;
  created_at: string;
  type: string;
  source_account: string;
  to?: string;
  from?: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
  starting_balance?: string;
  funder?: string;
  account?: string;
}

interface OperationsPage {
  records: RawOperationRecord[];
  next?: () => Promise<OperationsPage>;
}

export interface UseTransactionHistoryOptions {
  /** Stellar Ed25519 public key (`G...`, 56 chars) */
  publicKey: string;
  /** Target Stellar network preset (default: `'testnet'`) */
  network?: NetworkName;
  /** Optional Horizon URL override */
  horizonUrl?: string | undefined;
  /** Optional pre-configured Horizon.Server instance (overrides `horizonUrl`) */
  horizonServer?: Horizon.Server | undefined;
  /** Number of operations to fetch per page (default: `10`) */
  limit?: number;
}

export interface UseTransactionHistoryResult {
  payments: TransactionHistoryRecord[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  loadMore: () => Promise<void>;
  refetch: () => void;
}

/** Horizon amounts always carry seven decimals; keep them, but format exactly. */
const EXACT_AMOUNT = { minDecimals: STELLAR_DECIMALS, trimTrailingZeros: false } as const;

function processOperations(
  records: RawOperationRecord[],
  publicKey: string,
): TransactionHistoryRecord[] {
  return records.map((op) => {
    const date = new Date(op.created_at).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    let type = op.type;
    let direction: 'in' | 'out' | 'neutral' = 'neutral';
    let amount = '-';
    let asset = '-';
    let counterparty = '-';

    if (
      op.type === 'payment' ||
      op.type === 'path_payment_strict_receive' ||
      op.type === 'path_payment_strict_send'
    ) {
      const isReceive = op.to === publicKey;
      type = isReceive ? 'Receive' : 'Send';
      direction = isReceive ? 'in' : 'out';
      amount = formatStellarAmount(op.amount, EXACT_AMOUNT);
      asset = op.asset_type === 'native' ? 'XLM' : sanitizeDisplayText(op.asset_code, 12) || '-';
      counterparty = isReceive ? (op.from ?? op.source_account) : (op.to ?? '-');
    } else if (op.type === 'create_account') {
      const isFunder = op.funder === publicKey && op.account !== publicKey;
      type = isFunder ? 'Account Funded' : 'Account Created';
      direction = isFunder ? 'out' : 'in';
      amount = formatStellarAmount(op.starting_balance, EXACT_AMOUNT);
      asset = 'XLM';
      counterparty = isFunder ? (op.account ?? '-') : (op.funder ?? op.source_account);
    }

    return {
      id: op.id,
      date,
      type,
      direction,
      amount,
      asset,
      counterparty,
    };
  });
}

/**
 * Headless hook that validates a Stellar public key, fetches paginated account
 * operations from Horizon, normalizes payment/account-creation records, and
 * cancels in-flight requests on prop changes or unmount.
 */
export function useTransactionHistory({
  publicKey,
  network = 'testnet',
  horizonUrl,
  horizonServer,
  limit = 10,
}: UseTransactionHistoryOptions): UseTransactionHistoryResult {
  const [payments, setPayments] = useState<TransactionHistoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const nextPageRef = useRef<(() => Promise<OperationsPage>) | null>(null);
  const signalRef = useRef<AbortSignal | null>(null);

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
    setLoadingMore(false);
    nextPageRef.current = null;

    if (!publicKey) {
      setPayments([]);
      setHasMore(false);
      setError(null);
      setLoading(false);
      return;
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setPayments([]);
      setHasMore(false);
      setError('Invalid Stellar public key.');
      setLoading(false);
      return;
    }

    if (cache && !horizonServer) {
      const controller = new AbortController();
      signalRef.current = controller.signal;
      let applied: unknown;
      const unsubscribe = cache.subscribe<OperationsPage>(
        { resource: `operations:${limit}@${horizonUrl ?? ''}`, publicKey, network },
        async () => {
          const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
          return (await withExponentialRetry(() =>
            server.operations().forAccount(publicKey).order('desc').limit(limit).call(),
          )) as unknown as OperationsPage;
        },
        (snap) => {
          if (snap.data) {
            if (snap.data !== applied) {
              applied = snap.data;
              const page = snap.data;
              setPayments(processOperations(page.records, publicKey));
              nextPageRef.current = typeof page.next === 'function' ? page.next.bind(page) : null;
              setHasMore(page.records.length === limit && nextPageRef.current !== null);
            }
            setError(null);
          } else {
            applied = undefined;
            setPayments([]);
            setHasMore(false);
            setError(snap.error ? snap.error.message : null);
          }
          setLoading(snap.isLoading);
        },
        { staleTimeMs },
      );
      return () => {
        unsubscribe();
        controller.abort();
        signalRef.current = null;
      };
    }

    const controller = new AbortController();
    const { signal } = controller;
    signalRef.current = signal;

    const fetchHistory = async () => {
      try {
        setLoading(true);
        setError(null);
        const server =
          horizonServer ?? new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);

        if (!horizonServer) {
          cancelOnAbort(server.httpClient, signal);
        }
        const page = (await withExponentialRetry(
          () => server.operations().forAccount(publicKey).order('desc').limit(limit).call(),
          { signal },
        )) as unknown as OperationsPage;

        if (!signal.aborted) {
          setPayments(processOperations(page.records, publicKey));
          nextPageRef.current = typeof page.next === 'function' ? page.next.bind(page) : null;
          setHasMore(page.records.length === limit && nextPageRef.current !== null);
        }
      } catch (err: unknown) {
        if (!signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to fetch transaction history');
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    };

    void fetchHistory();

    return () => {
      controller.abort();
      signalRef.current = null;
    };
  }, [publicKey, network, horizonUrl, horizonServer, limit, cache, staleTimeMs, reloadToken]);

  const loadMore = useCallback(async () => {
    const signal = signalRef.current;
    if (!signal || !nextPageRef.current || loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = await withExponentialRetry(nextPageRef.current, { signal });
      if (signal.aborted) return;
      const more = processOperations(nextPage.records, publicKey);
      setPayments((prev) => [...prev, ...more]);
      nextPageRef.current =
        typeof nextPage.next === 'function' ? nextPage.next.bind(nextPage) : null;
      setHasMore(nextPage.records.length === limit && nextPageRef.current !== null);
    } catch (err: unknown) {
      if (!signal.aborted) {
        setError(err instanceof Error ? err.message : 'Failed to load more transactions');
      }
    } finally {
      if (!signal.aborted) {
        setLoadingMore(false);
      }
    }
  }, [limit, loadingMore, publicKey]);

  return { payments, loading, loadingMore, hasMore, error, loadMore, refetch };
}
