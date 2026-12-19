import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useEffect, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { EmptyState, Skeleton, StatusBadge, truncateKey } from '../primitives';
import './TransactionHistory.css';

export interface TransactionHistoryProps {
 publicKey:string;network?:NetworkName;horizonUrl?:string;limit?:number;className?:string;
 live?:boolean;onNewOperation?:(op:unknown)=>void;
}
interface ProcessedPayment{id:string;date:string;type:string;direction:'in'|'out'|'neutral';amount:string;asset:string;counterparty:string;}
interface RawOperationRecord{id:string;paging_token?:string;created_at:string;type:string;source_account:string;to?:string;from?:string;amount?:string;asset_type?:string;asset_code?:string;starting_balance?:string;funder?:string;account?:string;}
interface OperationsPage{records:RawOperationRecord[];next?:()=>Promise<OperationsPage>;}
interface StreamHandle{close:()=>void;}

function processOperations(records:RawOperationRecord[],publicKey:string):ProcessedPayment[]{return records.map(op=>{
 const date=new Date(op.created_at).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
 let type=op.type,direction:ProcessedPayment['direction']='neutral',amount='-',asset='-',counterparty='-';
 if(['payment','path_payment_strict_receive','path_payment_strict_send'].includes(op.type)){const receive=op.to===publicKey;type=receive?'Receive':'Send';direction=receive?'in':'out';amount=op.amount??'-';asset=op.asset_type==='native'?'XLM':(op.asset_code??'-');counterparty=receive?(op.from??op.source_account):(op.to??'-');}
 else if(op.type==='create_account'){const funder=op.funder===publicKey&&op.account!==publicKey;type=funder?'Account Funded':'Account Created';direction=funder?'out':'in';amount=op.starting_balance??'-';asset='XLM';counterparty=funder?(op.account??'-'):(op.funder??op.source_account);}
 else if(op.type==='invoke_host_function'){type='Soroban Call';counterparty=op.source_account;}
 else if(op.type==='change_trust'){type='Trustline';asset=op.asset_code??'-';counterparty=op.source_account;}
 return{id:op.id,date,type,direction,amount,asset,counterparty};
});}

export function TransactionHistory({publicKey,network='testnet',horizonUrl,limit=10,className='',live=false,onNewOperation}:TransactionHistoryProps):React.ReactElement{
 const[payments,setPayments]=useState<ProcessedPayment[]>([]);const[loading,setLoading]=useState(false);const[loadingMore,setLoadingMore]=useState(false);const[hasMore,setHasMore]=useState(false);const[error,setError]=useState<string|null>(null);const[streamError,setStreamError]=useState(false);
 const nextPageRef=useRef<(()=>Promise<OperationsPage>)|null>(null);const signalRef=useRef<AbortSignal|null>(null);const streamRef=useRef<StreamHandle|null>(null);
 useEffect(()=>{
  setLoadingMore(false);nextPageRef.current=null;setStreamError(false);
  if(!publicKey){setPayments([]);setHasMore(false);setError(null);setLoading(false);return;}
  if(!StrKey.isValidEd25519PublicKey(publicKey)){setPayments([]);setHasMore(false);setError('Invalid Stellar public key.');setLoading(false);return;}
  const controller=new AbortController();const{signal}=controller;signalRef.current=signal;let active=true;
  const closeStream=()=>{if(streamRef.current){streamRef.current.close();streamRef.current=null;}};
  const fetchHistory=async()=>{try{setLoading(true);setError(null);const server=new Horizon.Server(horizonUrl||NETWORK_PRESETS[network].horizonUrl);cancelOnAbort(server.httpClient,signal);
   const page=(await withExponentialRetry(()=>server.operations().forAccount(publicKey).order('desc').limit(limit).call(),{signal})) as unknown as OperationsPage;
   if(!active||signal.aborted)return;setPayments(processOperations(page.records,publicKey));nextPageRef.current=typeof page.next==='function'?page.next.bind(page):null;setHasMore(page.records.length===limit&&nextPageRef.current!==null);
   if(live){const cursor=page.records[0]?.paging_token??'now';try{const stream=server.operations().forAccount(publicKey).cursor(cursor).stream({onmessage:(operation)=>{if(!active||signal.aborted)return;const raw=operation as unknown as RawOperationRecord;onNewOperation?.(operation);const next=processOperations([raw],publicKey)[0];if(next)setPayments(prev=>prev.some(item=>item.id===next.id)?prev:[next,...prev]);setStreamError(false);},onerror:()=>{if(active&&!signal.aborted)setStreamError(true);}});streamRef.current=stream as unknown as StreamHandle;}catch{setStreamError(true);}}
  }catch(err:unknown){if(!signal.aborted)setError(err instanceof Error?err.message:'Failed to fetch transaction history');}finally{if(!signal.aborted)setLoading(false);}};
  void fetchHistory();return()=>{active=false;controller.abort();closeStream();signalRef.current=null;};
 },[publicKey,network,horizonUrl,limit,live,onNewOperation]);
 const handleLoadMore=async()=>{const signal=signalRef.current;if(!signal||!nextPageRef.current||loadingMore)return;setLoadingMore(true);try{const page=await withExponentialRetry(nextPageRef.current,{signal});if(signal.aborted)return;const more=processOperations(page.records,publicKey);setPayments(prev=>{const ids=new Set(prev.map(p=>p.id));return[...prev,...more.filter(p=>!ids.has(p.id))];});nextPageRef.current=typeof page.next==='function'?page.next.bind(page):null;setHasMore(page.records.length===limit&&nextPageRef.current!==null);}catch(err:unknown){if(!signal.aborted)setError(err instanceof Error?err.message:'Failed to load more transactions');}finally{if(!signal.aborted)setLoadingMore(false);}};
 if(!publicKey)return <EmptyState className={`loom-tx-history loom-empty ${className}`.trim()}>No public key provided</EmptyState>;
 if(loading)return <Skeleton label="Loading transaction history..." className={`loom-tx-history loom-loading ${className}`.trim()}/>;
 if(error)return <EmptyState variant="error" className={`loom-tx-history loom-error ${className}`.trim()}>Error: {error}</EmptyState>;
 return <div className={`loom-tx-history ${className}`.trim()}><div className="loom-tx-heading"><h3>Recent Transactions</h3>{live&&<StatusBadge variant={streamError?'danger':'success'}>{streamError?'Reconnecting':'Live'}</StatusBadge>}</div>
 {streamError&&<p className="loom-tx-stream-warning" role="status">Live updates are temporarily disconnected. Existing transaction history is still available.</p>}
 {payments.length===0?<EmptyState as="p" className="loom-empty">No recent transactions found.</EmptyState>:<><div className="loom-tx-table-wrap"><table className="loom-tx-table"><thead><tr><th>Date</th><th>Type</th><th>Counterparty</th><th>Asset</th><th>Amount</th></tr></thead><tbody>{payments.map(p=><tr key={p.id} data-testid="tx-row" className={live&&payments[0]?.id===p.id?'loom-tx-row-new':''}><td>{p.date}</td><td><StatusBadge variant={p.direction==='in'?'success':p.direction==='out'?'danger':'neutral'} className={`loom-badge loom-badge-${p.type.toLowerCase().replace(/\s+/g,'-')}`}>{p.type}</StatusBadge></td><td title={p.counterparty}>{truncateKey(p.counterparty)}</td><td>{p.asset}</td><td className={p.direction==='in'?'loom-text-success':''}>{p.direction==='in'?'+':''}{p.direction==='out'?'-':''}{p.amount}</td></tr>)}</tbody></table></div>{hasMore&&<button type="button" className="loom-load-more-btn" onClick={()=>void handleLoadMore()} disabled={loadingMore}>{loadingMore?'Loading...':'Load More'}</button>}</>}
 </div>;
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
  const registerRowRef = useCallback((index: number, el: HTMLTableRowElement | null) => {
    rowRefs.current[index] = el;
  }, []);
  const [activeRow, setActiveRow] = useState(0);
  const loomData = useLoomData();
  const cache = loomData?.cache;
  const staleTimeMs = loomData?.staleTimeMs;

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
  }, [publicKey, network, horizonUrl, horizonServer, limit, cache, staleTimeMs]);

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
                      interactive={interactive}
                      active={index === currentRow}
                      refIndex={index}
                      registerRowRef={registerRowRef}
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
