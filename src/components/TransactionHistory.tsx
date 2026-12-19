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
 return <div className={`loom-tx-history ${className}`.trim()}><div className="loom-tx-heading"><h3>Recent Transactions</h3>{live&&<StatusBadge variant={streamError?'danger':'success'} aria-label={streamError?'Live stream disconnected':'Live updates enabled'}>{streamError?'Reconnecting':'Live'}</StatusBadge>}</div>
 {streamError&&<p className="loom-tx-stream-warning" role="status">Live updates are temporarily disconnected. Existing transaction history is still available.</p>}
 {payments.length===0?<EmptyState as="p" className="loom-empty">No recent transactions found.</EmptyState>:<><div className="loom-tx-table-wrap"><table className="loom-tx-table"><thead><tr><th>Date</th><th>Type</th><th>Counterparty</th><th>Asset</th><th>Amount</th></tr></thead><tbody>{payments.map(p=><tr key={p.id} data-testid="tx-row" className={live&&payments[0]?.id===p.id?'loom-tx-row-new':''}><td>{p.date}</td><td><StatusBadge variant={p.direction==='in'?'success':p.direction==='out'?'danger':'neutral'} className={`loom-badge loom-badge-${p.type.toLowerCase().replace(/\s+/g,'-')}`}>{p.type}</StatusBadge></td><td title={p.counterparty}>{truncateKey(p.counterparty)}</td><td>{p.asset}</td><td className={p.direction==='in'?'loom-text-success':''}>{p.direction==='in'?'+':''}{p.direction==='out'?'-':''}{p.amount}</td></tr>)}</tbody></table></div>{hasMore&&<button type="button" className="loom-load-more-btn" onClick={()=>void handleLoadMore()} disabled={loadingMore}>{loadingMore?'Loading...':'Load More'}</button>}</>}
 </div>;
}
