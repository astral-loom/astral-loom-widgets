import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useEffect, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { EmptyState, Heading, Skeleton, StatusBadge, truncateKey } from '../primitives';
import type { HeadingLevel } from '../primitives';
import { STELLAR_DECIMALS, formatStellarAmount } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
import { VirtualList } from '../primitives/VirtualList';
import {
  AccountCreatedIcon,
  AccountFundedIcon,
  ErrorIcon,
  NeutralOpIcon,
  ReceiveIcon,
  SendIcon,
} from './StatusIcons';
import './TransactionHistory.css';

export interface TransactionHistoryProps {
  /** The Stellar public key to fetch transactions for */
  publicKey: string;
  /** The network to query */
  network?: NetworkName;
  /** Optional custom Horizon URL, overrides the network preset */
  horizonUrl?: string;
  /**
   * A pre-configured Horizon client to use instead of building one from
   * `horizonUrl` / `network`. When given, `horizonUrl` is ignored.
   */
  horizonServer?: Horizon.Server;
  /** Number of operations to fetch per page (default 10) */
  limit?: number;
  /** Optional extra CSS class */
  className?: string;
  /**
   * Render only the table rows that are scrolled into view (plus a small
   * buffer) inside a scrollable region. Useful once Load More has pulled in
   * hundreds of operations. Off by default, which renders every row.
   */
  virtualized?: boolean;
  /** Height in px of the scrollable table when `virtualized` is on (default 480). */
  maxHeight?: number;
  /** Heading level for the transaction history title (default 3) */
  headingLevel?: HeadingLevel;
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

/** Fixed row height used by the virtualized table, in px. */
const TX_ROW_HEIGHT = 41;
const DEFAULT_TABLE_MAX_HEIGHT = 480;
const VIRTUAL_ROW_STYLE: React.CSSProperties = { height: TX_ROW_HEIGHT };
const COLUMN_COUNT = 5;

/** Horizon amounts always carry seven decimals; keep them, but format exactly. */
const EXACT_AMOUNT = { minDecimals: STELLAR_DECIMALS, trimTrailingZeros: false } as const;

function renderTypeIcon(type: string): React.ReactElement {
  switch (type) {
    case 'Receive':
      return <ReceiveIcon />;
    case 'Send':
      return <SendIcon />;
    case 'Account Created':
      return <AccountCreatedIcon />;
    case 'Account Funded':
      return <AccountFundedIcon />;
    default:
      return <NeutralOpIcon />;
  }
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

function TableHead({ virtual }: { virtual: boolean }): React.ReactElement {
  return (
    <thead>
      <tr aria-rowindex={virtual ? 1 : undefined}>
        <th>Date</th>
        <th>Type</th>
        <th>Counterparty</th>
        <th>Asset</th>
        <th>Amount</th>
      </tr>
    </thead>
  );
}

interface TxRowProps {
  payment: ProcessedPayment;
  /** 1-based row index within the whole table, set only when virtualized. */
  rowIndex?: number;
}

/**
 * One operation row. Memoized so loading more pages or other state changes do
 * not re-render rows that are already on screen.
 */
const TxRow = React.memo(function TxRow({ payment, rowIndex }: TxRowProps): React.ReactElement {
  return (
    <tr
      data-testid="tx-row"
      aria-rowindex={rowIndex}
      style={rowIndex !== undefined ? VIRTUAL_ROW_STYLE : undefined}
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
          {renderTypeIcon(payment.type)}
          <span>{payment.type}</span>
        </StatusBadge>
      </td>
      <td title={payment.counterparty}>{truncateKey(payment.counterparty)}</td>
      <td>{payment.asset}</td>
      <td
        className={
          payment.direction === 'in'
            ? 'loom-text-success'
            : payment.direction === 'out'
              ? 'loom-text-danger'
              : ''
        }
      >
        {payment.direction === 'in' ? '+' : ''}
        {payment.direction === 'out' ? '-' : ''}
        {payment.amount}
      </td>
    </tr>
  );
});

function SpacerRow({ height }: { height: number }): React.ReactElement | null {
  if (height <= 0) return null;
  return (
    <tr className="loom-virtual-spacer" aria-hidden="true" style={{ height }}>
      <td colSpan={COLUMN_COUNT} />
    </tr>
  );
}

export function TransactionHistory({
  publicKey,
  network = 'testnet',
  horizonUrl,
  horizonServer,
  limit = 10,
  className = '',
  virtualized = false,
  maxHeight = DEFAULT_TABLE_MAX_HEIGHT,
  headingLevel = 3,
}: TransactionHistoryProps): React.ReactElement {
  const [payments, setPayments] = useState<ProcessedPayment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextPageRef = useRef<(() => Promise<OperationsPage>) | null>(null);
  const signalRef = useRef<AbortSignal | null>(null);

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
        const server =
          horizonServer ?? new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);

        // A widget-owned client is cancelled through its interceptors. An injected
        // client is shared with the host app and is never modified: an abort only
        // stops this widget waiting on it (withExponentialRetry races the signal).
        if (!horizonServer) cancelOnAbort(server.httpClient, signal);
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
  }, [publicKey, network, horizonUrl, horizonServer, limit]);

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
        <ErrorIcon />
        <span>Error: {error}</span>
      </EmptyState>
    );
  }

  return (
    <div className={`loom-tx-history ${className}`.trim()}>
      <Heading level={headingLevel}>Recent Transactions</Heading>
      {payments.length === 0 ? (
        <EmptyState as="p" className="loom-empty">
          No recent transactions found.
        </EmptyState>
      ) : (
        <>
          {virtualized ? (
            <VirtualList
              itemCount={payments.length}
              itemHeight={TX_ROW_HEIGHT}
              maxHeight={maxHeight}
              label={`Recent transactions (${payments.length})`}
              className="loom-tx-table-wrap"
            >
              {({ start, end, offsetBefore, offsetAfter }) => (
                // Header row is row 1, so data rows start at aria-rowindex 2.
                <table
                  className="loom-tx-table loom-tx-table--virtual"
                  aria-rowcount={payments.length + 1}
                >
                  <TableHead virtual />
                  <tbody>
                    <SpacerRow height={offsetBefore} />
                    {payments.slice(start, end).map((payment, i) => (
                      <TxRow key={payment.id} payment={payment} rowIndex={start + i + 2} />
                    ))}
                    <SpacerRow height={offsetAfter} />
                  </tbody>
                </table>
              )}
            </VirtualList>
          ) : (
            <div
              className="loom-tx-table-wrap"
              role="region"
              aria-label="Recent transactions table"
              tabIndex={0}
            >
              <table className="loom-tx-table">
                <TableHead virtual={false} />
                <tbody>
                  {payments.map((payment) => (
                    <TxRow key={payment.id} payment={payment} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
