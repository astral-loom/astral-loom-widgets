import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  callMock: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        operations() {
          return {
            forAccount: () => ({
              order: () => ({
                limit: () => ({
                  call: state.callMock,
                }),
              }),
            }),
          };
        }
      },
    },
  };
});

import { TransactionHistory } from '../TransactionHistory';

const myKey = Keypair.random().publicKey();
const otherKey = Keypair.random().publicKey();

describe('TransactionHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('handles missing and invalid public keys without hitting Horizon', () => {
    render(<TransactionHistory publicKey="" />);
    expect(screen.getByText('No public key provided')).toBeTruthy();
    expect(state.callMock).not.toHaveBeenCalled();

    cleanup();
    render(<TransactionHistory publicKey="NOT_VALID" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key');
    expect(state.callMock).not.toHaveBeenCalled();
  });

  it('distinguishes Receive, Send, Account Created (+), and Account Funded (-)', async () => {
    state.callMock.mockResolvedValueOnce({
      records: [
        {
          id: '1',
          created_at: '2026-10-01T10:00:00Z',
          type: 'payment',
          source_account: otherKey,
          from: otherKey,
          to: myKey,
          amount: '50.0000000',
          asset_type: 'native',
        },
        {
          id: '2',
          created_at: '2026-10-01T11:00:00Z',
          type: 'payment',
          source_account: myKey,
          from: myKey,
          to: otherKey,
          amount: '12.5000000',
          asset_type: 'credit_alphanum4',
          asset_code: 'USDC',
        },
        {
          id: '3',
          created_at: '2026-10-01T12:00:00Z',
          type: 'create_account',
          source_account: myKey,
          funder: myKey,
          account: otherKey,
          starting_balance: '10.0000000',
        },
        {
          id: '4',
          created_at: '2026-10-01T13:00:00Z',
          type: 'create_account',
          source_account: otherKey,
          funder: otherKey,
          account: myKey,
          starting_balance: '10000.0000000',
        },
      ],
    });

    render(<TransactionHistory publicKey={myKey} limit={10} />);

    const rows = await screen.findAllByTestId('tx-row');
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain('Receive');
    expect(rows[0].textContent).toContain('+50.0000000');
    expect(rows[1].textContent).toContain('Send');
    expect(rows[1].textContent).toContain('-12.5000000');
    expect(rows[2].textContent).toContain('Account Funded');
    expect(rows[2].textContent).toContain('-10.0000000');
    expect(rows[3].textContent).toContain('Account Created');
    expect(rows[3].textContent).toContain('+10000.0000000');
  });

  it('supports Load More cursor pagination from Horizon', async () => {
    const nextMock = vi.fn().mockResolvedValueOnce({
      records: [
        {
          id: 'page2-1',
          created_at: '2026-10-01T09:00:00Z',
          type: 'payment',
          source_account: otherKey,
          from: otherKey,
          to: myKey,
          amount: '7.0000000',
          asset_type: 'native',
        },
      ],
    });

    state.callMock.mockResolvedValueOnce({
      records: [
        {
          id: 'page1-1',
          created_at: '2026-10-01T10:00:00Z',
          type: 'payment',
          source_account: otherKey,
          from: otherKey,
          to: myKey,
          amount: '5.0000000',
          asset_type: 'native',
        },
        {
          id: 'page1-2',
          created_at: '2026-10-01T10:01:00Z',
          type: 'payment',
          source_account: otherKey,
          from: otherKey,
          to: myKey,
          amount: '6.0000000',
          asset_type: 'native',
        },
      ],
      next: nextMock,
    });

    render(<TransactionHistory publicKey={myKey} limit={2} />);

    expect(await screen.findAllByTestId('tx-row')).toHaveLength(2);
    const loadMoreBtn = screen.getByRole('button', { name: 'Load More' });
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(screen.getAllByTestId('tx-row')).toHaveLength(3);
    });
    expect(nextMock).toHaveBeenCalledTimes(1);
  });

  it('renders error alert when Horizon request fails', async () => {
    state.callMock.mockRejectedValueOnce(new Error('Rate limited'));
    render(<TransactionHistory publicKey={myKey} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Rate limited');
  });

  it('omits explorer links by default and renders network-specific Stellar Expert links when showExplorerLink is enabled', async () => {
    const txHash = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    const sampleRecords = [
      {
        id: 'tx-1',
        created_at: '2026-10-01T10:00:00Z',
        type: 'payment',
        source_account: otherKey,
        from: otherKey,
        to: myKey,
        amount: '10.0000000',
        asset_type: 'native',
        transaction_hash: txHash,
      },
      {
        id: 'tx-2',
        created_at: '2026-10-01T11:00:00Z',
        type: 'payment',
        source_account: otherKey,
        from: otherKey,
        to: myKey,
        amount: '5.0000000',
        asset_type: 'native',
      },
    ];

    state.callMock.mockResolvedValueOnce({ records: sampleRecords });
    render(<TransactionHistory publicKey={myKey} />);
    await screen.findAllByTestId('tx-row');
    expect(screen.queryByRole('link')).toBeNull();
    cleanup();

    const networkCases = [
      { network: 'testnet' as const, expectedPath: 'testnet' },
      { network: 'mainnet' as const, expectedPath: 'public' },
      { network: 'futurenet' as const, expectedPath: 'futurenet' },
    ];

    for (const { network, expectedPath } of networkCases) {
      state.callMock.mockResolvedValueOnce({ records: sampleRecords });
      render(<TransactionHistory publicKey={myKey} network={network} showExplorerLink />);

      const links = await screen.findAllByRole('link', {
        name: `View transaction ${txHash} on Stellar Expert`,
      });
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute('href')).toBe(
        `https://stellar.expert/explorer/${expectedPath}/tx/${txHash}`,
      );
      expect(links[0].getAttribute('target')).toBe('_blank');
      expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');

      const rows = screen.getAllByTestId('tx-row');
      expect(rows[1].textContent).toContain('-');
      cleanup();
    }
  });
});
