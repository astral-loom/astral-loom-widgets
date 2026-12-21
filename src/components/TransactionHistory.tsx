import React, { useCallback, useRef, useState } from 'react';
import type { Horizon } from '@stellar/stellar-sdk';
import type { NetworkName } from '../network';
import { EmptyState, Heading, Skeleton, StatusBadge, truncateKey } from '../primitives';
import type { HeadingLevel } from '../primitives';
import { VirtualList } from '../primitives/VirtualList';
import {
  useTransactionHistory,
  type TransactionHistoryRecord,
} from '../hooks/useTransactionHistory';
import {
  AccountCreatedIcon,
  AccountFundedIcon,
  ErrorIcon,
  NeutralOpIcon,
  ReceiveIcon,
  SendIcon,
} from './StatusIcons';
import './TransactionHistory.css';

export type { TransactionHistoryRecord } from '../hooks/useTransactionHistory';

export interface TransactionHistoryProps {
  /** The Stellar public key to fetch transactions for */
  publicKey: string;
  /** The network to query */
  network?: NetworkName;
  /** Optional custom Horizon URL, overrides the network preset */
  horizonUrl?: string | undefined;
  /**
   * A pre-configured Horizon client to use instead of building one from
   * `horizonUrl` / `network`. When given, `horizonUrl` is ignored.
   */
  horizonServer?: Horizon.Server | undefined;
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
}

/** Fixed row height used by the virtualized table, in px. */
const TX_ROW_HEIGHT = 41;
const DEFAULT_TABLE_MAX_HEIGHT = 480;
const COLUMN_COUNT = 5;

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

function TableHead({ virtual }: { virtual: boolean }): React.ReactElement {
  return (
    <thead>
      <tr aria-rowindex={virtual ? 1 : undefined}>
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
  payment: TransactionHistoryRecord;
  /** 1-based row index within the whole table, set only when virtualized. */
  rowIndex?: number;
  interactive?: boolean;
  active?: boolean;
  refIndex?: number;
  registerRowRef?: (index: number, el: HTMLTableRowElement | null) => void;
  onFocus?: (() => void) | undefined;
  onKeyDown?: ((e: React.KeyboardEvent<HTMLTableRowElement>) => void) | undefined;
  onActivate?: (() => void) | undefined;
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
  onFocus,
  onKeyDown,
  onActivate,
}: TxRowProps): React.ReactElement {
  const rowRefCallback = React.useCallback(
    (el: HTMLTableRowElement | null) => {
      if (refIndex !== undefined && registerRowRef) registerRowRef(refIndex, el);
      if (el && rowIndex !== undefined) el.style.height = `${TX_ROW_HEIGHT}px`;
    },
    [refIndex, registerRowRef],
  );
  return (
    <tr
      ref={rowRefCallback}
      data-testid="tx-row"
      aria-rowindex={rowIndex}
      className={interactive ? 'loom-tx-row-interactive' : undefined}
      tabIndex={interactive ? (active ? 0 : -1) : undefined}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onClick={onActivate}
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
    <tr
      className="loom-virtual-spacer"
      aria-hidden="true"
      ref={(el) => {
        if (el) el.style.height = `${height}px`;
      }}
    >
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
  onRowActivate,
}: TransactionHistoryProps): React.ReactElement {
  const { payments, loading, loadingMore, hasMore, error, loadMore } = useTransactionHistory({
    publicKey,
    network,
    horizonUrl,
    horizonServer,
    limit,
  });
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const registerRowRef = useCallback((index: number, el: HTMLTableRowElement | null) => {
    rowRefs.current[index] = el;
  }, []);
  const [activeRow, setActiveRow] = useState(0);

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
        <Skeleton label="Loading transaction history..." />
      </div>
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
                  <caption className="loom-sr-only">
                    Recent transactions for account {truncateKey(publicKey)}
                  </caption>
                  <TableHead virtual />
                  <tbody>
                    <SpacerRow height={offsetBefore} />
                    {payments.slice(start, end).map((payment, i) => {
                      const index = start + i;
                      return (
                        <TxRow
                          key={payment.id}
                          payment={payment}
                          rowIndex={index + 2}
                          interactive={interactive}
                          active={index === currentRow}
                          refIndex={index}
                          registerRowRef={registerRowRef}
                          onFocus={interactive ? () => setActiveRow(index) : undefined}
                          onKeyDown={interactive ? (e) => handleRowKeyDown(e, index) : undefined}
                          onActivate={interactive ? () => onRowActivate?.(payment) : undefined}
                        />
                      );
                    })}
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
                <caption className="loom-sr-only">
                  Recent transactions for account {truncateKey(publicKey)}
                </caption>
                <TableHead virtual={false} />
                <tbody>
                  {payments.map((payment, index) => (
                    <TxRow
                      key={payment.id}
                      payment={payment}
                      refIndex={index}
                      registerRowRef={registerRowRef}
                      interactive={interactive}
                      active={currentRow === index}
                      onFocus={interactive ? () => setActiveRow(index) : undefined}
                      onKeyDown={interactive ? (e) => handleRowKeyDown(e, index) : undefined}
                      onActivate={interactive ? () => onRowActivate?.(payment) : undefined}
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
              onClick={() => void loadMore()}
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
