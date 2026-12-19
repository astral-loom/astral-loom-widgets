import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { EmptyState, Skeleton, StatusBadge, truncateKey } from '../primitives';
import './TransactionHistory.css';

export type TransactionFilter = 'all' | 'payments' | 'swaps' | 'account' | 'soroban';
export interface TransactionHistoryProps {
  publicKey: string; network?: NetworkName; horizonUrl?: string; limit?: number; className?: string;
  showFilters?: boolean; defaultFilter?: TransactionFilter;
}
interface ProcessedPayment { id: string; date: string; type: string; category: Exclude<TransactionFilter,'all'>; direction: 'in'|'out'|'neutral'; amount: string; asset: string; counterparty: string; }
interface RawOperationRecord { id:string; created_at:string; type:string; source_account:string; to?:string; from?:string; amount?:string; asset_type?:string; asset_code?:string; starting_balance?:string; funder?:string; account?:string; [key:string]:unknown; }
interface OperationsPage { records:RawOperationRecord[]; next?:()=>Promise<OperationsPage>; }

export function processOperations(records: RawOperationRecord[], publicKey: string): ProcessedPayment[] {
 return records.map((op) => {
  const date=new Date(op.created_at).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  let type=op.type, category:ProcessedPayment['category']='account', direction:ProcessedPayment['direction']='neutral', amount='-', asset='-', counterparty='-';
  if (['payment','create_claimable_balance','claim_claimable_balance'].includes(op.type)) {
   category='payments'; const receive=op.to===publicKey || op.type==='claim_claimable_balance';
   type=receive?'Receive':'Send'; direction=receive?'in':'out'; amount=op.amount??'-'; asset=op.asset_type==='native'?'XLM':(op.asset_code??'-');
   counterparty=receive?(op.from??op.source_account):(op.to??'-');
  } else if (op.type==='path_payment_strict_receive' || op.type==='path_payment_strict_send') {\n   category='swaps'; type='Swap'; direction='neutral'; amount=op.amount??'-'; asset=op.asset_type==='native'?'XLM':(op.asset_code??'-'); counterparty=op.source_account;\n  } else if (op.type==='create_account') {
   category='account'; const funder=op.funder===publicKey&&op.account!==publicKey; type=funder?'Account Funded':'Account Created'; direction=funder?'out':'in'; amount=op.starting_balance??'-'; asset='XLM'; counterparty=funder?(op.account??'-'):(op.funder??op.source_account);
  } else if (op.type==='invoke_host_function' || op.type==='extend_footprint_ttl' || op.type==='restore_footprint') {
   category='soroban'; type='Soroban Call'; counterparty=op.source_account;
  } else if (op.type==='change_trust' || op.type==='allow_trust' || op.type==='set_trust_line_flags') {
   category='account'; type='Trustline'; counterparty=op.source_account; asset=String(op.asset_code??'-');
  } else if (op.type.includes('path_payment')) {
   category='swaps'; type='Swap'; direction='neutral'; asset=String(op.asset_code??'-'); counterparty=op.source_account;
  } else if (op.type==='manage_sell_offer'||op.type==='manage_buy_offer'||op.type==='create_passive_sell_offer') {
   category='swaps'; type='Offer'; counterparty=op.source_account;
  } else { counterparty=op.source_account; }
  return {id:op.id,date,type,category,direction,amount,asset,counterparty};
 });
}

export function TransactionHistory({publicKey,network='testnet',horizonUrl,limit=10,className='',showFilters=false,defaultFilter='all'}:TransactionHistoryProps):React.ReactElement {
 const [payments,setPayments]=useState<ProcessedPayment[]>([]); const [loading,setLoading]=useState(false); const [loadingMore,setLoadingMore]=useState(false); const [hasMore,setHasMore]=useState(false); const [error,setError]=useState<string|null>(null); const [filter,setFilter]=useState<TransactionFilter>(defaultFilter); const [search,setSearch]=useState('');
 const nextPageRef=useRef<(()=>Promise<OperationsPage>)|null>(null); const signalRef=useRef<AbortSignal|null>(null);
 useEffect(()=>{setFilter(defaultFilter)},[defaultFilter]);
 useEffect(()=>{
  setLoadingMore(false);nextPageRef.current=null;
  if(!publicKey){setPayments([]);setHasMore(false);setError(null);setLoading(false);return;}
  if(!StrKey.isValidEd25519PublicKey(publicKey)){setPayments([]);setHasMore(false);setError('Invalid Stellar public key.');setLoading(false);return;}
  const controller=new AbortController();const {signal}=controller;signalRef.current=signal;
  const fetchHistory=async()=>{try{setLoading(true);setError(null);const server=new Horizon.Server(horizonUrl||NETWORK_PRESETS[network].horizonUrl);cancelOnAbort(server.httpClient,signal);const page=(await withExponentialRetry(()=>server.operations().forAccount(publicKey).order('desc').limit(limit).call(),{signal})) as unknown as OperationsPage;if(!signal.aborted){setPayments(processOperations(page.records,publicKey));nextPageRef.current=typeof page.next==='function'?page.next.bind(page):null;setHasMore(page.records.length===limit&&nextPageRef.current!==null);}}catch(err:unknown){if(!signal.aborted)setError(err instanceof Error?err.message:'Failed to fetch transaction history');}finally{if(!signal.aborted)setLoading(false);}};
  void fetchHistory();return()=>{controller.abort();signalRef.current=null;};
 },[publicKey,network,horizonUrl,limit]);
 const handleLoadMore=async()=>{const signal=signalRef.current;if(!signal||!nextPageRef.current||loadingMore)return;setLoadingMore(true);try{const page=await withExponentialRetry(nextPageRef.current,{signal});if(signal.aborted)return;const more=processOperations(page.records,publicKey);setPayments(prev=>{const ids=new Set(prev.map(p=>p.id));return [...prev,...more.filter(p=>!ids.has(p.id))];});nextPageRef.current=typeof page.next==='function'?page.next.bind(page):null;setHasMore(page.records.length===limit&&nextPageRef.current!==null);}catch(err:unknown){if(!signal.aborted)setError(err instanceof Error?err.message:'Failed to load more transactions');}finally{if(!signal.aborted)setLoadingMore(false);}};
 const visible=useMemo(()=>payments.filter(p=>(filter==='all'||p.category===filter)&&(!search.trim()||`${p.asset} ${p.counterparty} ${p.type}`.toLowerCase().includes(search.trim().toLowerCase()))),[payments,filter,search]);
 if(!publicKey)return <EmptyState className={`loom-tx-history loom-empty ${className}`.trim()}>No public key provided</EmptyState>;
 if(loading)return <Skeleton label="Loading transaction history..." className={`loom-tx-history loom-loading ${className}`.trim()}/>;
 if(error)return <EmptyState variant="error" className={`loom-tx-history loom-error ${className}`.trim()}>Error: {error}</EmptyState>;
 const filters:TransactionFilter[]=['all','payments','swaps','account','soroban'];
 return <div className={`loom-tx-history ${className}`.trim()}><h3>Recent Transactions</h3>
 {showFilters&&<div className="loom-tx-controls"><div className="loom-tx-filter-chips" role="group" aria-label="Filter transactions by type">{filters.map(item=><button type="button" key={item} aria-pressed={filter===item} className={filter===item?'loom-tx-filter-chip is-active':'loom-tx-filter-chip'} onClick={()=>setFilter(item)}>{item==='all'?'All':item==='payments'?'Payments':item==='swaps'?'Swaps':item==='account'?'Account':'Soroban'}</button>)}</div><label className="loom-tx-search-label">Search asset or counterparty<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search asset or address" className="loom-tx-search"/></label></div>}
 {visible.length===0?<EmptyState as="p" className="loom-empty">{payments.length===0?'No recent transactions found.':'No transactions match the selected filters.'}</EmptyState>:<>
 <div className="loom-tx-table-wrap"><table className="loom-tx-table"><thead><tr><th>Date</th><th>Type</th><th>Counterparty</th><th>Asset</th><th>Amount</th></tr></thead><tbody>{visible.map(p=><tr key={p.id} data-testid="tx-row"><td>{p.date}</td><td><StatusBadge variant={p.direction==='in'?'success':p.direction==='out'?'danger':'neutral'} className={`loom-badge loom-badge-${p.type.toLowerCase().replace(/\s+/g,'-')}`}>{p.type}</StatusBadge></td><td title={p.counterparty}>{truncateKey(p.counterparty)}</td><td>{p.asset}</td><td className={p.direction==='in'?'loom-text-success':''}>{p.direction==='in'?'+':''}{p.direction==='out'?'-':''}{p.amount}</td></tr>)}</tbody></table></div>
 {hasMore&&<button type="button" className="loom-load-more-btn" onClick={()=>void handleLoadMore()} disabled={loadingMore}>{loadingMore?'Loading...':'Load More'}</button>}</>}
 </div>;
}
