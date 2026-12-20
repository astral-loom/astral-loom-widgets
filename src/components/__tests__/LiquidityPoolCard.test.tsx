import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { poolCall, accountCall } = vi.hoisted(() => ({ poolCall: vi.fn(), accountCall: vi.fn() }));
vi.mock('@stellar/stellar-sdk', async (original) => {
  const actual = await original<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class {
        liquidityPools() {
          return { liquidityPoolId: () => ({ call: poolCall }) };
        }
        accounts() {
          return { accountId: () => ({ call: accountCall }) };
        }
      },
    },
  };
});
import { LiquidityPoolCard } from '../LiquidityPoolCard';
afterEach(() => {
  cleanup();
  poolCall.mockReset();
  accountCall.mockReset();
});

const poolId = 'a'.repeat(64);
const pool = {
  id: poolId,
  fee_bp: 30,
  total_shares: '10.0000000',
  reserves: [
    { asset: 'native', amount: '100.0000000' },
    { asset: 'USD:GABC', amount: '50.0000000' },
  ],
};
const publicKey = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

describe('LiquidityPoolCard', () => {
  it('renders reserves and computes exact proportional underlying amounts', async () => {
    poolCall.mockResolvedValue({
      id: 'a'.repeat(64),
      fee_bp: 30,
      total_shares: '10.0000000',
      reserves: [
        { asset: 'native', amount: '100.0000000' },
        { asset: 'USD:GABC', amount: '50.0000000' },
      ],
    });
    render(<LiquidityPoolCard poolId={'a'.repeat(64)} userShares="2.0000000" />);
    expect(await screen.findByText('0.30%')).toBeTruthy();
    expect(screen.getByText('20')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
  });
  it('rejects malformed pool IDs', async () => {
    render(<LiquidityPoolCard poolId="bad" />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
  it('rejects invalid public keys', async () => {
    render(<LiquidityPoolCard poolId={poolId} publicKey="bad" />);
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid Stellar public key');
  });
  it('reports Horizon failures and handles pools without two reserves', async () => {
    poolCall.mockRejectedValueOnce(new Error('Pool missing'));
    const { unmount } = render(<LiquidityPoolCard poolId={poolId} userShares="1" />);
    expect((await screen.findByRole('alert')).textContent).toContain('Pool missing');
    unmount();
    poolCall.mockResolvedValueOnce({ ...pool, reserves: [{ asset: 'native', amount: '1' }] });
    render(<LiquidityPoolCard poolId={poolId} userShares="0" />);
    expect(await screen.findByText('Total shares')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Deposit' })).toBeNull();
  });
  it('looks up LP shares from the account when userShares is omitted', async () => {
    poolCall.mockResolvedValue(pool);
    accountCall.mockResolvedValue({
      balances: [
        { asset_type: 'liquidity_pool_shares', liquidity_pool_id: poolId, balance: '2.0000000' },
      ],
    });
    render(<LiquidityPoolCard poolId={poolId} publicKey={publicKey} />);
    await waitFor(() => expect(accountCall).toHaveBeenCalled());
    expect(await screen.findByText('2.0000000')).toBeTruthy();
  });
  it('runs deposit and withdraw actions and reports errors', async () => {
    poolCall.mockResolvedValue(pool);
    const onDeposit = vi.fn().mockRejectedValueOnce(new Error('Deposit failed'));
    const onWithdraw = vi.fn().mockResolvedValue(undefined);
    render(
      <LiquidityPoolCard
        poolId={poolId}
        userShares="2.0000000"
        onDeposit={onDeposit}
        onWithdraw={onWithdraw}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Deposit' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Deposit failed');
    cleanup();
    poolCall.mockResolvedValue(pool);
    render(<LiquidityPoolCard poolId={poolId} userShares="2.0000000" onWithdraw={onWithdraw} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(onWithdraw).toHaveBeenCalled());
  });
});
