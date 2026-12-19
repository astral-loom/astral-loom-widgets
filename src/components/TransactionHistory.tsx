import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useEffect, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { EmptyState, Skeleton, StatusBadge, truncateKey } from '../primitives';
import './TransactionHistory.css';

export interface TransactionHistoryProps {
  /** The Stellar public key to fetch transactions for */
  publicKey: string;
  /** The network to query */
  network?: NetworkName;
  /** Optional custom Horizon URL, overrides the network preset */
  horizonUrl?: string;
  /** Number of operations to fetch per page (default 10) */
  limit?: number;
  /** Optional extra CSS class */
  className?: string;
  /**
   * Optional row action. When provided, rows become keyboard-interactive: a single Tab stop
   * (roving tabindex), ArrowUp/ArrowDown/Home/End to move between rows, Enter/Space to activate.
   */
  onRowActivate?: (record: TransactionHistoryRecord) => void;
}

export interface TransactionHistoryRecord {
  id: string;
  date: string;
  type: string;
  direction: 'in' | 'out' | 'neutral';
  amount: string;
  asset: string;
  counterparty: string;
}

interface ProcessedPayment {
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

function processOperations(records: RawOperationRecord[], publicKey: string): ProcessedPayment[] {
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
      amount = op.amount ?? '-';
      asset = op.asset_type === 'native' ? 'XLM' : (op.asset_code ?? '-');
      counterparty = isReceive ? (op.from ?? op.source_account) : (op.to ?? '-');
    } else if (op.type === 'create_account') {
      const isFunder = op.funder === publicKey && op.account !== publicKey;
      type = isFunder ? 'Account Funded' : 'Account Created';
      direction = isFunder ? 'out' : 'in';
      amount = op.starting_balance ?? '-';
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

export function TransactionHistory({
  publicKey,
  network = 'testnet',
  horizonUrl,
  limit = 10,
  className = '',
  onRowActivate,
}: TransactionHistoryProps): React.ReactElement {
  const [payments, setPayments] = useState<ProcessedPayment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextPageRef = useRef<(() => Promise<OperationsPage>) | null>(null);
  const signalRef = useRef<AbortSignal | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const [activeRow, setActiveRow] = useState(0);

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

    const controller = new AbortController();
    const { signal } = controller;
    signalRef.current = signal;
    const fetchHistory = async () => {
      try {
        setLoading(true);
        setError(null);
        const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);

        cancelOnAbort(server.httpClient, signal);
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
  }, [publicKey, network, horizonUrl, limit]);

  const handleLoadMore = async () => {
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
  };

  const interactive = typeof onRowActivate === 'function';
  const currentRow = Math.min(activeRow, Math.max(payments.length - 1, 0));

  const focusRow = (index: number) => {
    const target = Math.max(0, Math.min(index, payments.length - 1));
    setActiveRow(target);
    rowRefs.current[target]?.focus();
  };

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLTableRowElement>, index: number) => {
    if (!interactive || e.target !== e.currentTarget) return;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusRow(index + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        focusRow(index - 1);
        break;
      case 'Home':
        e.preventDefault();
        focusRow(0);
        break;
      case 'End':
        e.preventDefault();
        focusRow(payments.length - 1);
        break;
      case 'Enter':
      case ' ': {
        e.preventDefault();
        const record = payments[index];
        if (record) onRowActivate?.(record);
        break;
      }
    }
  };

  if (!publicKey) {
    return (
      <EmptyState className={`loom-tx-history loom-empty ${className}`.trim()}>
        No public key provided
      </EmptyState>
    );
  }

  if (loading) {
    return (
      <Skeleton
        label="Loading transaction history..."
        className={`loom-tx-history loom-loading ${className}`.trim()}
      />
    );
  }

  if (error) {
    return (
      <EmptyState variant="error" className={`loom-tx-history loom-error ${className}`.trim()}>
        Error: {error}
      </EmptyState>
    );
  }

  return (
    <div className={`loom-tx-history ${className}`.trim()}>
      <h3>Recent Transactions</h3>
      {payments.length === 0 ? (
        <EmptyState as="p" className="loom-empty">
          No recent transactions found.
        </EmptyState>
      ) : (
        <>
          <div className="loom-tx-table-wrap">
            <table className="loom-tx-table">
              <caption className="loom-sr-only">
                Recent transactions for account {truncateKey(publicKey)}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Type</th>
                  <th scope="col">Counterparty</th>
                  <th scope="col">Asset</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment, index) => (
                  <tr
                    key={payment.id}
                    data-testid="tx-row"
                    ref={(el) => {
                      rowRefs.current[index] = el;
                    }}
                    className={interactive ? 'loom-tx-row-interactive' : undefined}
                    tabIndex={interactive ? (index === currentRow ? 0 : -1) : undefined}
                    onFocus={interactive ? () => setActiveRow(index) : undefined}
                    onKeyDown={interactive ? (e) => handleRowKeyDown(e, index) : undefined}
                    onClick={interactive ? () => onRowActivate?.(payment) : undefined}
                  >
                    <td>{payment.date}</td>
                    <td>
                      <StatusBadge
                        variant={
                          payment.direction === 'in'
                            ? 'success'
                            : payment.direction === 'out'
                              ? 'danger'
                              : 'neutral'
                        }
                        className={`loom-badge loom-badge-${payment.type.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        {payment.type}
                      </StatusBadge>
                    </td>
                    <td title={payment.counterparty}>{truncateKey(payment.counterparty)}</td>
                    <td>{payment.asset}</td>
                    <td className={payment.direction === 'in' ? 'loom-text-success' : ''}>
                      {payment.direction === 'in' ? '+' : ''}
                      {payment.direction === 'out' ? '-' : ''}
                      {payment.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasMore && (
            <button
              type="button"
              className="loom-load-more-btn"
              onClick={handleLoadMore}
              disabled={loadingMore}
            >
              {loadingMore ? 'Loading...' : 'Load More'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
