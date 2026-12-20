import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const { mockCall } = vi.hoisted(() => ({ mockCall: vi.fn() }));
vi.mock('@stellar/stellar-sdk', async (original) => {
  const actual = await original<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class {
        claimableBalances() {
          return { claimant: () => ({ limit: () => ({ call: mockCall }) }) };
        }
      },
    },
  };
});
import { ClaimableBalancesList } from '../ClaimableBalancesList';
afterEach(() => {
  cleanup();
  mockCall.mockReset();
});

const publicKey = Keypair.random().publicKey();
const baseItem = {
  id: 'balance-1',
  amount: '5.0000000',
  asset: 'native',
  last_modified_time: new Date().toISOString(),
  claimants: [{ destination: publicKey, predicate: 'unconditional' }],
};

describe('ClaimableBalancesList', () => {
  it('loads claimable records and renders asset and status', async () => {
    mockCall.mockResolvedValue({
      records: [
        {
          id: 'balance-1',
          amount: '5.0000000',
          asset: 'native',
          last_modified_time: new Date().toISOString(),
          claimants: [{ destination: publicKey, predicate: 'unconditional' }],
        },
      ],
    });
    render(<ClaimableBalancesList publicKey={publicKey} />);
    expect(await screen.findByText('Claimable')).toBeTruthy();
    expect(screen.getByText('5.0000000')).toBeTruthy();
  });
  it('rejects an invalid public key', async () => {
    render(<ClaimableBalancesList publicKey="invalid" />);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key'),
    );
  });
  it('shows an error when Horizon fails and an empty state when no balances exist', async () => {
    mockCall.mockRejectedValueOnce(new Error('Horizon down'));
    const { unmount } = render(<ClaimableBalancesList publicKey={publicKey} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Horizon down');
    unmount();
    mockCall.mockResolvedValueOnce({ records: [] });
    render(<ClaimableBalancesList publicKey={publicKey} />);
    expect((await screen.findByText('No claimable balances found.')).textContent).toBeTruthy();
  });
  it('evaluates absolute, relative, and, or and not predicates', async () => {
    const future = new Date(Date.now() + 3600_000).toISOString();
    const past = new Date(Date.now() - 3600_000).toISOString();
    mockCall.mockResolvedValue({
      records: [
        {
          ...baseItem,
          id: 'abs-future',
          claimants: [{ destination: publicKey, predicate: { abs_before: future } }],
        },
        {
          ...baseItem,
          id: 'abs-past',
          claimants: [{ destination: publicKey, predicate: { abs_before: past } }],
        },
        {
          ...baseItem,
          id: 'locked',
          claimants: [{ destination: publicKey, predicate: { not: 'unconditional' } }],
        },
        {
          ...baseItem,
          id: 'rel-future',
          claimants: [{ destination: publicKey, predicate: { rel_before: 3600 } }],
        },
        {
          ...baseItem,
          id: 'rel-past',
          claimants: [{ destination: publicKey, predicate: { rel_before: -1 } }],
        },
        {
          ...baseItem,
          id: 'and',
          claimants: [
            {
              destination: publicKey,
              predicate: { and: ['unconditional', { abs_before: future }] },
            },
          ],
        },
        {
          ...baseItem,
          id: 'or',
          claimants: [
            { destination: publicKey, predicate: { or: [{ abs_before: past }, 'unconditional'] } },
          ],
        },
        {
          ...baseItem,
          id: 'not',
          claimants: [{ destination: publicKey, predicate: { not: { abs_before: past } } }],
        },
        {
          ...baseItem,
          id: 'other',
          asset: 'USD:GABC',
          sponsor: publicKey,
          claimants: [{ destination: Keypair.random().publicKey(), predicate: 'unconditional' }],
        },
      ],
    });
    render(<ClaimableBalancesList publicKey={publicKey} />);
    expect((await screen.findAllByText('Locked')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Claimable').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Expired').length).toBeGreaterThan(0);
    expect(screen.getByText(publicKey)).toBeTruthy();
  });
  it('calls onClaim and reports claim failures', async () => {
    mockCall.mockResolvedValue({ records: [baseItem] });
    const onClaim = vi.fn().mockRejectedValueOnce(new Error('Claim failed'));
    render(<ClaimableBalancesList publicKey={publicKey} onClaim={onClaim} />);
    const button = await screen.findByRole('button', { name: 'Claim' });
    fireEvent.click(button);
    expect((await screen.findByText('Claim failed')).textContent).toBeTruthy();
    onClaim.mockResolvedValueOnce(undefined);
    await waitFor(() => expect(onClaim).toHaveBeenCalledWith(baseItem));
  });
});
