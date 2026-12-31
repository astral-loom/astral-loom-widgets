import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import {
  CopyButton,
  EmptyState,
  Heading,
  LiveRegion,
  Skeleton,
  StatusBadge,
  truncateKey,
} from '../primitives';
import type { HeadingLevel } from '../primitives';
import { STELLAR_DECIMALS, formatStellarAmount } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
import {
  sanitizeExportFilename,
  serializeTransactionsToCsv,
  serializeTransactionsToJson,
  triggerBlobDownload,
} from '../utils/export';
import { VirtualList } from '../primitives/VirtualList';
import { useLoomData } from '../data/LoomDataProvider';
import {
  AccountCreatedIcon,
  AccountFundedIcon,
  ErrorIcon,
  NeutralOpIcon,
  ReceiveIcon,
  SendIcon,
} from './StatusIcons';
import { OfflineNotice } from './OfflineNotice';
import { useOnlineStatus, useReconnectRetry } from '../hooks/useOnlineStatus';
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
  /**
   * Optional row action. When provided, rows become keyboard-interactive: a single Tab stop
   * (roving tabindex), ArrowUp/ArrowDown/Home/End to move between rows, Enter/Space to activate.
   */
  onRowActivate?: (record: TransactionHistoryRecord) => void;
  /**
   * When true, renders a keyboard-accessible expand toggle per row revealing full
   * transaction hash, counterparty address, asset issuer, paging token, memo, and
   * operation metadata with copy actions.
   */
  expandableRows?: boolean;
  /**
   * When true, renders client-side Export CSV and Export JSON buttons for the
   * currently loaded transaction records.
   */
  enableExport?: boolean;
  /**
   * Optional base filename used for CSV/JSON exports (extension is appended automatically).
   */
  exportFilename?: string;
  /** Refetch automatically when the browser comes back online after a failed request. */
  retryOnReconnect?: boolean;
}

export interface TransactionHistoryRecord {
  id: string;
  date: string;
  type: string;
  direction: 'in' | 'out' | 'neutral';
  amount: string;
  asset: string;
  counterparty: string;
  transactionHash?: string | undefined;
  sourceAccount?: string | undefined;
  pagingToken?: string | undefined;
  assetIssuer?: string | undefined;
  rawType?: string | undefined;
  memo?: string | undefined;
  memoType?: string | undefined;
}

type ProcessedPayment = TransactionHistoryRecord;

interface RawOperationRecord {
  id: string;
  created_at: string;
  type: string;
  source_account: string;
  transaction_hash?: string;
  paging_token?: string;
  to?: string;
  from?: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  starting_balance?: string;
  funder?: string;
  account?: string;
  memo?: string;
  memo_type?: string;
  transaction?: {
    hash?: string;
    memo?: string;
    memo_type?: string;
  };
}

interface OperationsPage {
  records: RawOperationRecord[];
  next?: () => Promise<OperationsPage>;
}

/** Fixed row height used by the virtualized table, in px. */
const TX_ROW_HEIGHT = 41;
const DEFAULT_TABLE_MAX_HEIGHT = 480;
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

    const transactionHash = op.transaction_hash ?? op.transaction?.hash;
    const memo = op.memo ?? op.transaction?.memo;
    const memoType = op.memo_type ?? op.transaction?.memo_type;

    return {
      id: op.id,
      date,
      type,
      direction,
      amount,
      asset,
      counterparty,
      transactionHash,
      sourceAccount: op.source_account,
      pagingToken: op.paging_token,
      assetIssuer: op.asset_issuer,
      rawType: op.type,
      memo,
      memoType,
    };
  });
}

function TableHead({
  virtual,
  expandable = false,
}: {
  virtual: boolean;
  expandable?: boolean;
}): React.ReactElement {
  return (
    <thead>
      <tr aria-rowindex={virtual ? 1 : undefined}>
        {expandable && (
          <th scope="col" className="loom-tx-expand-col">
            <span className="loom-sr-only">Details</span>
          </th>
        )}
        <th scope="col">Date</th>
        <th scope="col">Type</th>
        <th scope="col">Counterparty</th>
        <th scope="col">Asset</th>
        <th scope="col">Amount</th>
      </tr>
    </thead>
  );
}

interface TxRowProps {
  payment: ProcessedPayment;
  /** 1-based row index within the whole table, set only when virtualized. */
  rowIndex?: number;
  interactive?: boolean;
  active?: boolean;
  expandable?: boolean;
  expanded?: boolean;
  refIndex?: number;
  registerRowRef?: (index: number, el: HTMLTableRowElement | null) => void;
  onFocus?: (() => void) | undefined;
  onKeyDown?: ((e: React.KeyboardEvent<HTMLTableRowElement>) => void) | undefined;
  onActivate?: (() => void) | undefined;
  onToggleExpand?: ((id: string) => void) | undefined;
}

/**
 * One operation row. Memoized so loading more pages or other state changes do
 * not re-render rows that are already on screen.
 */
const TxRow = React.memo(function TxRow({
  payment,
  rowIndex,
  refIndex,
  registerRowRef,
  interactive = false,
  active = false,
  expandable = false,
  expanded = false,
  onFocus,
  onKeyDown,
  onActivate,
  onToggleExpand,
}: TxRowProps): React.ReactElement {
  const rowRefCallback = React.useCallback(
    (el: HTMLTableRowElement | null) => {
      if (refIndex !== undefined && registerRowRef) registerRowRef(refIndex, el);
      if (el && rowIndex !== undefined) el.style.height = `${TX_ROW_HEIGHT}px`;
    },
    [refIndex, registerRowRef],
  );

  const detailId = `loom-tx-detail-${payment.id}`;
  const columnCount = expandable ? COLUMN_COUNT + 1 : COLUMN_COUNT;
  const sanitizedMemo = payment.memo ? sanitizeDisplayText(payment.memo) : '';

  const handleRowClick = () => {
    if (interactive) onActivate?.();
    if (expandable) onToggleExpand?.(payment.id);
  };

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLTableRowElement>) => {
    onKeyDown?.(e);
    if (
      expandable &&
      !interactive &&
      e.target === e.currentTarget &&
      (e.key === 'Enter' || e.key === ' ')
    ) {
      e.preventDefault();
      onToggleExpand?.(payment.id);
    }
  };

  const handleToggleButtonClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onToggleExpand?.(payment.id);
  };

  const rowClassName = [
    interactive || expandable ? 'loom-tx-row-interactive' : '',
    expanded ? 'loom-tx-row-expanded' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <tr
        ref={rowRefCallback}
        data-testid="tx-row"
        aria-rowindex={rowIndex}
        className={rowClassName || undefined}
        tabIndex={interactive ? (active ? 0 : -1) : undefined}
        onFocus={onFocus}
        onKeyDown={interactive || expandable ? handleRowKeyDown : undefined}
        onClick={interactive || expandable ? handleRowClick : undefined}
      >
        {expandable && (
          <td className="loom-tx-expand-cell">
            <button
              type="button"
              className="loom-tx-expand-btn"
              aria-expanded={expanded}
              aria-controls={detailId}
              aria-label={expanded ? 'Collapse transaction details' : 'Expand transaction details'}
              onClick={handleToggleButtonClick}
            >
              <svg
                className={`loom-tx-expand-icon ${expanded ? 'loom-tx-expand-icon--open' : ''}`.trim()}
                viewBox="0 0 16 16"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 4 10 8 6 12" />
              </svg>
            </button>
          </td>
        )}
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
      {expandable && expanded && (
        <tr id={detailId} className="loom-tx-detail-row" data-testid="tx-detail-row">
          <td colSpan={columnCount} className="loom-tx-detail-cell">
            <div className="loom-tx-detail-panel">
              <dl className="loom-tx-detail-grid">
                <div className="loom-tx-detail-item">
                  <dt className="loom-tx-detail-label">Transaction Hash</dt>
                  <dd className="loom-tx-detail-value-row">
                    <span className="loom-tx-detail-value">{payment.transactionHash || '—'}</span>
                    {payment.transactionHash && (
                      <CopyButton
                        value={payment.transactionHash}
                        label="Copy Hash"
                        copiedLabel="Copied!"
                        copySuccessStatus="Transaction hash copied to clipboard."
                        ariaLabel="Copy transaction hash"
                        className="loom-tx-detail-copy-btn"
                      />
                    )}
                  </dd>
                </div>

                <div className="loom-tx-detail-item">
                  <dt className="loom-tx-detail-label">Counterparty</dt>
                  <dd className="loom-tx-detail-value-row">
                    <span className="loom-tx-detail-value">{payment.counterparty}</span>
                    {payment.counterparty && payment.counterparty !== '-' && (
                      <CopyButton
                        value={payment.counterparty}
                        label="Copy Counterparty"
                        copiedLabel="Copied!"
                        copySuccessStatus="Counterparty address copied to clipboard."
                        ariaLabel="Copy counterparty address"
                        className="loom-tx-detail-copy-btn"
                      />
                    )}
                  </dd>
                </div>

                {payment.sourceAccount && (
                  <div className="loom-tx-detail-item">
                    <dt className="loom-tx-detail-label">Source Account</dt>
                    <dd className="loom-tx-detail-value-row">
                      <span className="loom-tx-detail-value">{payment.sourceAccount}</span>
                    </dd>
                  </div>
                )}

                {payment.assetIssuer && (
                  <div className="loom-tx-detail-item">
                    <dt className="loom-tx-detail-label">Asset Issuer</dt>
                    <dd className="loom-tx-detail-value-row">
                      <span className="loom-tx-detail-value">{payment.assetIssuer}</span>
                      <CopyButton
                        value={payment.assetIssuer}
                        label="Copy Issuer"
                        copiedLabel="Copied!"
                        copySuccessStatus="Asset issuer copied to clipboard."
                        ariaLabel="Copy asset issuer"
                        className="loom-tx-detail-copy-btn"
                      />
                    </dd>
                  </div>
                )}

                {payment.pagingToken && (
                  <div className="loom-tx-detail-item">
                    <dt className="loom-tx-detail-label">Paging Token</dt>
                    <dd className="loom-tx-detail-value-row">
                      <span className="loom-tx-detail-value">{payment.pagingToken}</span>
                    </dd>
                  </div>
                )}

                <div className="loom-tx-detail-item">
                  <dt className="loom-tx-detail-label">Operation</dt>
                  <dd className="loom-tx-detail-value-row">
                    <span className="loom-tx-detail-value">
                      {payment.rawType ?? payment.type} (#{payment.id})
                    </span>
                  </dd>
                </div>

                {sanitizedMemo && (
                  <div className="loom-tx-detail-item">
                    <dt className="loom-tx-detail-label">
                      Memo{payment.memoType ? ` (${payment.memoType})` : ''}
                    </dt>
                    <dd className="loom-tx-detail-value-row">
                      <span className="loom-tx-detail-value">{sanitizedMemo}</span>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </td>
        </tr>
      )}
    </>
  );
});

function SpacerRow({
  height,
  colSpan = COLUMN_COUNT,
}: {
  height: number;
  colSpan?: number;
}): React.ReactElement | null {
  if (height <= 0) return null;
  return (
    <tr
      className="loom-virtual-spacer"
      aria-hidden="true"
      ref={(el) => {
        if (el) el.style.height = `${height}px`;
      }}
    >
      <td colSpan={colSpan} />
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
  onRowActivate,
  expandableRows = false,
  enableExport = false,
  exportFilename,
  retryOnReconnect = false,
}: TransactionHistoryProps): React.ReactElement {
  const [payments, setPayments] = useState<ProcessedPayment[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const nextPageRef = useRef<(() => Promise<OperationsPage>) | null>(null);
  const signalRef = useRef<AbortSignal | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const registerRowRef = useCallback((index: number, el: HTMLTableRowElement | null) => {
    rowRefs.current[index] = el;
  }, []);
  const toggleRowExpanded = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);
  const [activeRow, setActiveRow] = useState(0);
  const loomData = useLoomData();
  const cache = loomData?.cache;
  const staleTimeMs = loomData?.staleTimeMs;
  const online = useOnlineStatus();
  const reloadKey = useReconnectRetry(retryOnReconnect, error !== null);

  useEffect(() => {
    setLoadingMore(false);
    setAnnouncement('');
    setExpandedIds(new Set());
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

    if (cache) {
      // Shared path: sibling widgets with the same key reuse one request and cached data.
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
            // Only reset the list when a new page arrives, not on validating-flag changes.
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
  }, [publicKey, network, horizonUrl, horizonServer, limit, cache, staleTimeMs, reloadKey]);

  const handleLoadMore = async () => {
    const signal = signalRef.current;
    if (!signal || !nextPageRef.current || loadingMore) return;
    setLoadingMore(true);
    setAnnouncement('');
    try {
      const nextPage = await withExponentialRetry(nextPageRef.current, { signal });
      if (signal.aborted) return;
      const more = processOperations(nextPage.records, publicKey);
      setPayments((prev) => [...prev, ...more]);
      setAnnouncement(
        more.length === 1 ? '1 more transaction loaded' : `${more.length} more transactions loaded`,
      );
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
      <div className={`loom-tx-history loom-loading ${className}`.trim()}>
        <Heading level={headingLevel}>Recent Transactions</Heading>
        {!online && <OfflineNotice />}
        <Skeleton label="Loading transaction history..." />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState variant="error" className={`loom-tx-history loom-error ${className}`.trim()}>
        {!online && <OfflineNotice />}
        <ErrorIcon />
        <span>Error: {error}</span>
      </EmptyState>
    );
  }

  const handleExportCsv = () => {
    if (payments.length === 0) return;
    const defaultBase = `stellar-transactions-${publicKey.slice(0, 8)}`;
    const filename = sanitizeExportFilename(exportFilename, 'csv', defaultBase);
    triggerBlobDownload(serializeTransactionsToCsv(payments), filename, 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    if (payments.length === 0) return;
    const defaultBase = `stellar-transactions-${publicKey.slice(0, 8)}`;
    const filename = sanitizeExportFilename(exportFilename, 'json', defaultBase);
    triggerBlobDownload(
      serializeTransactionsToJson(payments),
      filename,
      'application/json;charset=utf-8',
    );
  };

  const columnCount = expandableRows ? COLUMN_COUNT + 1 : COLUMN_COUNT;

  return (
    <div className={`loom-tx-history ${className}`.trim()}>
      <div className="loom-tx-header">
        <Heading level={headingLevel}>Recent Transactions</Heading>
        {enableExport && (
          <div className="loom-tx-export-actions">
            <button
              type="button"
              className="loom-export-btn"
              onClick={handleExportCsv}
              disabled={payments.length === 0}
            >
              Export CSV
            </button>
            <button
              type="button"
              className="loom-export-btn"
              onClick={handleExportJson}
              disabled={payments.length === 0}
            >
              Export JSON
            </button>
          </div>
        )}
      </div>
      {!online && <OfflineNotice />}
      <LiveRegion message={announcement} />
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
                  <caption className="loom-sr-only">
                    Recent transactions for account {truncateKey(publicKey)}
                  </caption>
                  <TableHead virtual expandable={expandableRows} />
                  <tbody>
                    <SpacerRow height={offsetBefore} colSpan={columnCount} />
                    {payments.slice(start, end).map((payment, i) => {
                      const index = start + i;
                      return (
                        <TxRow
                          key={payment.id}
                          payment={payment}
                          rowIndex={index + 2}
                          interactive={interactive}
                          active={index === currentRow}
                          expandable={expandableRows}
                          expanded={expandableRows && expandedIds.has(payment.id)}
                          refIndex={index}
                          registerRowRef={registerRowRef}
                          onFocus={interactive ? () => setActiveRow(index) : undefined}
                          onKeyDown={interactive ? (e) => handleRowKeyDown(e, index) : undefined}
                          onActivate={interactive ? () => onRowActivate?.(payment) : undefined}
                          onToggleExpand={expandableRows ? toggleRowExpanded : undefined}
                        />
                      );
                    })}
                    <SpacerRow height={offsetAfter} colSpan={columnCount} />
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
                <caption className="loom-sr-only">
                  Recent transactions for account {truncateKey(publicKey)}
                </caption>
                <TableHead virtual={false} expandable={expandableRows} />
                <tbody>
                  {payments.map((payment, index) => (
                    <TxRow
                      key={payment.id}
                      payment={payment}
                      interactive={interactive}
                      active={index === currentRow}
                      expandable={expandableRows}
                      expanded={expandableRows && expandedIds.has(payment.id)}
                      refIndex={index}
                      registerRowRef={registerRowRef}
                      onFocus={interactive ? () => setActiveRow(index) : undefined}
                      onKeyDown={interactive ? (e) => handleRowKeyDown(e, index) : undefined}
                      onActivate={interactive ? () => onRowActivate?.(payment) : undefined}
                      onToggleExpand={expandableRows ? toggleRowExpanded : undefined}
                    />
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
