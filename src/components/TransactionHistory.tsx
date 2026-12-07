import React, { useEffect, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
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
  /** Show an external Stellar Expert link column for each transaction (default false) */
  showExplorerLink?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

interface ProcessedPayment {
  id: string;
  date: string;
  type: string;
  direction: 'in' | 'out' | 'neutral';
  amount: string;
  asset: string;
  counterparty: string;
  transactionHash?: string;
}

interface RawOperationRecord {
  id: string;
  created_at: string;
  type: string;
  source_account: string;
  transaction_hash?: string;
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

function truncateKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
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
      transactionHash: op.transaction_hash,
    };
  });
}

export function TransactionHistory({
  publicKey,
  network = 'testnet',
  horizonUrl,
  limit = 10,
  showExplorerLink = false,
  className = '',
}: TransactionHistoryProps): React.ReactElement {
  const [payments, setPayments] = useState<ProcessedPayment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextPageRef = useRef<(() => Promise<OperationsPage>) | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    let isCurrent = true;
    nextPageRef.current = null;

    if (!publicKey) {
      setPayments([]);
      setHasMore(false);
      setError(null);
      setLoading(false);
      return () => {
        isCurrent = false;
      };
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setPayments([]);
      setHasMore(false);
      setError('Invalid Stellar public key.');
      setLoading(false);
      return () => {
        isCurrent = false;
      };
    }

    const fetchHistory = async () => {
      try {
        setLoading(true);
        setError(null);
        const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);

        const page = (await server
          .operations()
          .forAccount(publicKey)
          .order('desc')
          .limit(limit)
          .call()) as unknown as OperationsPage;

        if (isCurrent) {
          setPayments(processOperations(page.records, publicKey));
          nextPageRef.current = typeof page.next === 'function' ? page.next.bind(page) : null;
          setHasMore(page.records.length === limit && nextPageRef.current !== null);
        }
      } catch (err: unknown) {
        if (isCurrent) {
          setError(err instanceof Error ? err.message : 'Failed to fetch transaction history');
        }
      } finally {
        if (isCurrent) {
          setLoading(false);
        }
      }
    };

    void fetchHistory();

    return () => {
      isCurrent = false;
      mountedRef.current = false;
    };
  }, [publicKey, network, horizonUrl, limit]);

  const handleLoadMore = async () => {
    if (!nextPageRef.current || loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = await nextPageRef.current();
      if (!mountedRef.current) return;
      const more = processOperations(nextPage.records, publicKey);
      setPayments((prev) => [...prev, ...more]);
      nextPageRef.current =
        typeof nextPage.next === 'function' ? nextPage.next.bind(nextPage) : null;
      setHasMore(nextPage.records.length === limit && nextPageRef.current !== null);
    } catch (err: unknown) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to load more transactions');
      }
    } finally {
      if (mountedRef.current) {
        setLoadingMore(false);
      }
    }
  };

  if (!publicKey) {
    return (
      <div className={`loom-tx-history loom-empty ${className}`.trim()}>No public key provided</div>
    );
  }

  if (loading) {
    return (
      <div
        className={`loom-tx-history loom-loading ${className}`.trim()}
        role="status"
        aria-busy="true"
      >
        Loading transaction history...
      </div>
    );
  }

  if (error) {
    return (
      <div className={`loom-tx-history loom-error ${className}`.trim()} role="alert">
        Error: {error}
      </div>
    );
  }

  return (
    <div className={`loom-tx-history ${className}`.trim()}>
      <h3>Recent Transactions</h3>
      {payments.length === 0 ? (
        <p className="loom-empty">No recent transactions found.</p>
      ) : (
        <>
          <div className="loom-tx-table-wrap">
            <table className="loom-tx-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Counterparty</th>
                  <th>Asset</th>
                  <th>Amount</th>
                  {showExplorerLink && <th>Explorer</th>}
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id} data-testid="tx-row">
                    <td>{payment.date}</td>
                    <td>
                      <span
                        className={`loom-badge loom-badge-${payment.type.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        {payment.type}
                      </span>
                    </td>
                    <td title={payment.counterparty}>{truncateKey(payment.counterparty)}</td>
                    <td>{payment.asset}</td>
                    <td className={payment.direction === 'in' ? 'loom-text-success' : ''}>
                      {payment.direction === 'in' ? '+' : ''}
                      {payment.direction === 'out' ? '-' : ''}
                      {payment.amount}
                    </td>
                    {showExplorerLink && (
                      <td>
                        {payment.transactionHash ? (
                          <a
                            href={`${NETWORK_PRESETS[network].explorerUrl}/tx/${payment.transactionHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`View transaction ${payment.transactionHash} on Stellar Expert`}
                          >
                            View
                          </a>
                        ) : (
                          '-'
                        )}
                      </td>
                    )}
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
