import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const { mockCall } = vi.hoisted(() => ({ mockCall: vi.fn() }));
vi.mock('@stellar/stellar-sdk', async (original) => {
  const actual = await original<typeof import('@stellar/stellar-sdk')>();
  return { ...actual, Horizon: { ...actual.Horizon, Server: class { claimableBalances() { return { claimant: () => ({ limit: () => ({ call: mockCall }) }) }; } } } };
});
import { ClaimableBalancesList } from '../ClaimableBalancesList';
afterEach(() => { cleanup(); mockCall.mockReset(); });

describe('ClaimableBalancesList', () => {
  it('loads claimable records and renders asset and status', async () => {
    const publicKey = Keypair.random().publicKey();
    mockCall.mockResolvedValue({ records: [{ id: 'balance-1', amount: '5.0000000', asset: 'native', last_modified_time: new Date().toISOString(), claimants: [{ destination: publicKey, predicate: 'unconditional' }] }] });
    render(<ClaimableBalancesList publicKey={publicKey} />);
    expect(await screen.findByText('Claimable')).toBeTruthy();
    expect(screen.getByText('5.0000000')).toBeTruthy();
  });
  it('rejects an invalid public key', async () => {
    render(<ClaimableBalancesList publicKey="invalid" />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key'));
  });
});
