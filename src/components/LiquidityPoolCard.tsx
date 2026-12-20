import React, { useEffect, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { AssetBadge } from './AssetBadge';
import './LiquidityPoolCard.css';

export interface LiquidityPoolCardProps {
  poolId: string;
  network?: NetworkName;
  horizonUrl?: string;
  userShares?: string;
  publicKey?: string;
  onDeposit?: () => void | Promise<void>;
  onWithdraw?: () => void | Promise<void>;
  className?: string;
}
interface PoolAsset {
  asset: string;
  amount: string;
}
interface PoolRecord {
  id: string;
  fee_bp: number;
  total_shares: string;
  reserves: PoolAsset[];
}
function assetInfo(value: string): { code: string; issuer?: string } {
  if (value === 'native') return { code: 'XLM' };
  const index = value.lastIndexOf(':');
  return index > 0
    ? { code: value.slice(0, index), issuer: value.slice(index + 1) }
    : { code: value };
}
function toUnits(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{0,7}))?$/.exec(value);
  if (!match) throw new Error('Horizon returned an invalid decimal amount.');
  return BigInt(match[1]!) * 10_000_000n + BigInt((match[2] ?? '').padEnd(7, '0'));
}
function fromUnits(value: bigint): string {
  const whole = value / 10_000_000n,
    fraction = (value % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
async function runAction(
  action?: () => void | Promise<void>,
  setBusy?: (v: boolean) => void,
  setError?: (v: string) => void,
) {
  if (!action || !setBusy || !setError) return;
  setBusy(true);
  setError('');
  try {
    await action();
  } catch (cause) {
    setError(cause instanceof Error ? cause.message : 'Action failed.');
  } finally {
    setBusy(false);
  }
}

export function LiquidityPoolCard({
  poolId,
  network = 'testnet',
  horizonUrl,
  userShares,
  publicKey,
  onDeposit,
  onWithdraw,
  className = '',
}: LiquidityPoolCardProps): React.ReactElement {
  const [pool, setPool] = useState<PoolRecord | null>(null);
  const [shares, setShares] = useState(userShares ?? '0');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!/^[0-9a-fA-F]{64}$/.test(poolId)) {
      setError('Pool ID must be exactly 64 hexadecimal characters.');
      setLoading(false);
      return;
    }
    if (publicKey && !StrKey.isValidEd25519PublicKey(publicKey)) {
      setError('Invalid Stellar public key.');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
        const record = (await server
          .liquidityPools()
          .liquidityPoolId(poolId.toLowerCase())
          .call()) as unknown as PoolRecord;
        if (!active || controller.signal.aborted) return;
        setPool(record);
        if (userShares !== undefined) setShares(userShares);
        else if (publicKey) {
          const account = await server.accounts().accountId(publicKey).call();
          const lp = account.balances.find(
            (balance) =>
              balance.asset_type === 'liquidity_pool_shares' &&
              'liquidity_pool_id' in balance &&
              balance.liquidity_pool_id === poolId.toLowerCase(),
          );
          if (active && !controller.signal.aborted) setShares(lp?.balance ?? '0');
        }
      } catch (cause) {
        if (active && !controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Unable to load liquidity pool.');
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [poolId, network, horizonUrl, publicKey, userShares]);
  let underlying: string[] = [];
  if (pool && pool.reserves.length === 2 && toUnits(pool.total_shares) > 0n) {
    const numerator = toUnits(shares),
      denominator = toUnits(pool.total_shares);
    underlying = pool.reserves.map((reserve) =>
      fromUnits((toUnits(reserve.amount) * numerator) / denominator),
    );
  }
  return (
    <section className={`loom-liquidity-pool ${className}`.trim()} aria-busy={loading}>
      <h3>Liquidity pool</h3>
      {loading && <p role="status">Loading pool…</p>}
      {error && <p role="alert">{error}</p>}
      {pool && !loading && !error && (
        <>
          <div className="loom-liquidity-assets">
            {pool.reserves.map((reserve, index) => {
              const asset = assetInfo(reserve.asset);
              return (
                <div key={reserve.asset}>
                  <AssetBadge assetCode={asset.code} issuer={asset.issuer} />
                  <strong>{reserve.amount}</strong>
                  {shares !== '0' && (
                    <small>
                      Your share: <span>{underlying[index] ?? '0'}</span>
                    </small>
                  )}
                </div>
              );
            })}
          </div>
          <dl className="loom-liquidity-metrics">
            <div>
              <dt>Pool fee</dt>
              <dd>{(pool.fee_bp / 100).toFixed(2)}%</dd>
            </div>
            <div>
              <dt>Total shares</dt>
              <dd>{pool.total_shares}</dd>
            </div>
            <div>
              <dt>Your LP shares</dt>
              <dd>{shares}</dd>
            </div>
          </dl>
          {(onDeposit || onWithdraw) && (
            <div className="loom-liquidity-actions">
              {onDeposit && (
                <button
                  disabled={busy}
                  onClick={() => void runAction(onDeposit, setBusy, setError)}
                >
                  Deposit
                </button>
              )}
              {onWithdraw && (
                <button
                  disabled={busy || shares === '0'}
                  onClick={() => void runAction(onWithdraw, setBusy, setError)}
                >
                  Withdraw
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
