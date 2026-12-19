import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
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

  it('discards an old page when the network changes mid-pagination', async () => {
    let finish!: () => void;
    const next = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              records: [
                {
                  id: 'late',
                  type: 'payment',
                  from: otherKey,
                  to: myKey,
                  amount: '99',
                  asset_type: 'native',
                  created_at: '2026-10-01T10:00:00Z',
                },
              ],
            });
        }),
    );
    state.callMock
      .mockResolvedValueOnce({
        records: [
          {
            id: 'first',
            type: 'payment',
            from: otherKey,
            to: myKey,
            amount: '1',
            asset_type: 'native',
            created_at: '2026-10-01T10:00:00Z',
          },
        ],
        next,
      })
      .mockResolvedValueOnce({ records: [] });
    const view = render(<TransactionHistory publicKey={myKey} limit={1} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load More' }));
    expect(next).toHaveBeenCalledOnce();
    view.rerender(
      <TransactionHistory publicKey={myKey} limit={1} horizonUrl="https://other.example" />,
    );
    await act(async () => {
      finish();
    });
    expect(screen.queryAllByTestId('tx-row')).toHaveLength(0);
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

  it('renders empty state, neutral operations, and Load More error handling', async () => {
    state.callMock.mockResolvedValueOnce({ records: [] });
    render(<TransactionHistory publicKey={myKey} />);
    expect(await screen.findByText('No recent transactions found.')).toBeTruthy();

    cleanup();
    const failingNext = vi.fn().mockRejectedValueOnce(new Error('Pagination failed'));
    state.callMock.mockResolvedValueOnce({
      records: [
        {
          id: 'neutral-1',
          created_at: '2026-10-01T14:00:00Z',
          type: 'manage_data',
          source_account: myKey,
        },
      ],
      next: failingNext,
    });

    render(<TransactionHistory publicKey={myKey} limit={1} />);
    const rows = await screen.findAllByTestId('tx-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('manage_data');

    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Pagination failed');
    expect(failingNext).toHaveBeenCalledTimes(1);
  });
});

describe('TransactionHistory responsive card layout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.callMock.mockResolvedValue({
      records: [
        {
          id: '1',
          created_at: '2026-10-01T10:00:00Z',
          type: 'payment',
          source_account: otherKey,
          from: otherKey,
          to: myKey,
          amount: '5.0000000',
          asset_type: 'native',
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders inside the container-query wrapper and keeps table semantics', async () => {
    const { container } = render(<TransactionHistory publicKey={myKey} />);
    const table = await screen.findByRole('table');
    expect(container.firstElementChild?.classList.contains('loom-tx-history')).toBe(true);
    expect(container.firstElementChild?.contains(table)).toBe(true);
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Date',
      'Type',
      'Counterparty',
      'Asset',
      'Amount',
    ]);
    expect(screen.getAllByRole('cell')).toHaveLength(5);
  });

  it('labels every cell with a data-label matching its column header', async () => {
    render(<TransactionHistory publicKey={myKey} />);
    const row = (await screen.findAllByTestId('tx-row'))[0] as HTMLElement;
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent);
    const labels = Array.from(row.querySelectorAll('td')).map((td) =>
      td.getAttribute('data-label'),
    );
    expect(labels).toEqual(headers);
  });

  it('does not duplicate label text in the cell content', async () => {
    render(<TransactionHistory publicKey={myKey} />);
    const row = (await screen.findAllByTestId('tx-row'))[0] as HTMLElement;
    expect(row.textContent).not.toMatch(/Counterparty|Amount/);
  });
});
