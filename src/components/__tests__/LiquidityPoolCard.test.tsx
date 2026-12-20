import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const { poolCall } = vi.hoisted(() => ({ poolCall: vi.fn() }));
vi.mock('@stellar/stellar-sdk', async (original) => {
  const actual = await original<typeof import('@stellar/stellar-sdk')>();
  return { ...actual, Horizon: { ...actual.Horizon, Server: class { liquidityPools() { return { liquidityPoolId: () => ({ call: poolCall }) }; } } } };
});
import { LiquidityPoolCard } from '../LiquidityPoolCard';
afterEach(() => { cleanup(); poolCall.mockReset(); });

describe('LiquidityPoolCard', () => {
  it('renders reserves and computes exact proportional underlying amounts', async () => {
    poolCall.mockResolvedValue({ id: 'a'.repeat(64), fee_bp: 30, total_shares: '10.0000000', reserves: [{ asset: 'native', amount: '100.0000000' }, { asset: 'USD:GABC', amount: '50.0000000' }] });
    render(<LiquidityPoolCard poolId={'a'.repeat(64)} userShares="2.0000000" />);
    expect(await screen.findByText('0.30%')).toBeTruthy();
    expect(screen.getByText('20')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
  });
  it('rejects malformed pool IDs', async () => {
    render(<LiquidityPoolCard poolId="bad" />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
