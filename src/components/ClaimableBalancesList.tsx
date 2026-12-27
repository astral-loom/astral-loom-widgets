import React, { useEffect, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { AssetBadge } from './AssetBadge';
import './ClaimableBalancesList.css';

export type ClaimPredicate =
  | 'unconditional'
  | { abs_before: string }
  | { rel_before: number }
  | { and: ClaimPredicate[] }
  | { or: ClaimPredicate[] }
  | { not: ClaimPredicate };
export interface ClaimableBalanceItem {
  id: string;
  amount: string;
  asset: string;
  sponsor?: string;
  last_modified_time?: string;
  claimants: Array<{ destination: string; predicate: ClaimPredicate }>;
  [key: string]: unknown;
}
export interface ClaimableBalancesListProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  onClaim?: (balance: ClaimableBalanceItem) => Promise<void>;
  className?: string;
}
type Evaluation = { allowed: boolean; nextChange?: number | undefined; expired: boolean };
function evaluate(predicate: ClaimPredicate, createdAt: number, now: number): Evaluation {
  if (predicate === 'unconditional') return { allowed: true, expired: false };
  if ('abs_before' in predicate) {
    const boundary = Date.parse(predicate.abs_before);
    return {
      allowed: now < boundary,
      nextChange: boundary > now ? boundary : undefined,
      expired: now >= boundary,
    };
  }
  if ('rel_before' in predicate) {
    const boundary = createdAt + predicate.rel_before * 1000;
    return {
      allowed: now < boundary,
      nextChange: boundary > now ? boundary : undefined,
      expired: now >= boundary,
    };
  }
  if ('not' in predicate) {
    const result = evaluate(predicate.not, createdAt, now);
    return {
      allowed: !result.allowed,
      nextChange: result.nextChange,
      expired: result.allowed && result.expired,
    };
  }
  const entries = 'and' in predicate ? predicate.and : predicate.or;
  const results = entries.map((entry) => evaluate(entry, createdAt, now));
  const allowed =
    'and' in predicate ? results.every((r) => r.allowed) : results.some((r) => r.allowed);
  const future = results.map((r) => r.nextChange).filter((n): n is number => n !== undefined);
  return {
    allowed,
    nextChange: future.length ? Math.min(...future) : undefined,
    expired: !allowed && results.length > 0 && results.every((r) => r.expired),
  };
}
function parseAsset(asset: string): { code: string; issuer?: string } {
  if (asset === 'native') return { code: 'XLM' };
  const split = asset.lastIndexOf(':');
  return split > 0
    ? { code: asset.slice(0, split), issuer: asset.slice(split + 1) }
    : { code: asset };
}

export function ClaimableBalancesList({
  publicKey,
  network = 'testnet',
  horizonUrl,
  onClaim,
  className = '',
}: ClaimableBalancesListProps): React.ReactElement {
  const [items, setItems] = useState<ClaimableBalanceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [claiming, setClaiming] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setItems([]);
      setError('Invalid Stellar public key.');
      return;
    }
    const controller = new AbortController();
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
        const page = await server.claimableBalances().claimant(publicKey).limit(200).call();
        if (active && !controller.signal.aborted)
          setItems(page.records as unknown as ClaimableBalanceItem[]);
      } catch (cause) {
        if (active && !controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Unable to load claimable balances.');
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [publicKey, network, horizonUrl]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const claim = async (item: ClaimableBalanceItem) => {
    if (!onClaim || claiming) return;
    setClaiming(item.id);
    setError('');
    try {
      await onClaim(item);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Claim action failed.');
    } finally {
      setClaiming(null);
    }
  };
  return (
    <section className={`loom-claimable-list ${className}`.trim()} aria-busy={loading}>
      <h3>Claimable balances</h3>
      {loading && <p role="status">Loading claimable balances…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && items.length === 0 && (
        <p role="status">No claimable balances found.</p>
      )}
      <ul>
        {items.map((item) => {
          const createdAt = Date.parse(item.last_modified_time ?? '') || now;
          const own = item.claimants.find((claimant) => claimant.destination === publicKey);
          const result = own
            ? evaluate(own.predicate, createdAt, now)
            : { allowed: false, expired: true };
          const status = result.allowed ? 'Claimable' : result.expired ? 'Expired' : 'Locked';
          const asset = parseAsset(item.asset);
          return (
            <li key={item.id}>
              <div className="loom-claimable-main">
                <AssetBadge assetCode={asset.code} issuer={asset.issuer} size="sm" />
                <strong>{item.amount}</strong>
                <span className={`loom-claimable-status loom-claimable-${status.toLowerCase()}`}>
                  {status}
                </span>
              </div>
              {item.sponsor && (
                <p>
                  Sponsor: <code>{item.sponsor}</code>
                </p>
              )}
              {result.nextChange && (
                <p>
                  {status === 'Locked' ? 'Available' : 'Predicate changes'}:{' '}
                  {new Date(result.nextChange).toLocaleString()}
                </p>
              )}
              {onClaim && (
                <button
                  type="button"
                  disabled={!result.allowed || claiming === item.id || claiming !== null}
                  onClick={() => void claim(item)}
                >
                  {claiming === item.id ? 'Claiming…' : 'Claim'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
