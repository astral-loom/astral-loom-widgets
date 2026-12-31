import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const horizon = await vi.hoisted(async () => {
  const m = await import('../../test-utils/stellar-mocks');
  return m.createHorizonMock();
});

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const { mockStellarSdk } = await import('../../test-utils/stellar-mocks');
  return mockStellarSdk(await importOriginal<typeof import('@stellar/stellar-sdk')>(), { horizon });
});

import { TransactionHistory } from '../TransactionHistory';

const myKey = Keypair.random().publicKey();
const otherKey = Keypair.random().publicKey();

describe('TransactionHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    horizon.reset();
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
    horizon.operationsCall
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
    expect(horizon.operationsCall).not.toHaveBeenCalled();

    cleanup();
    render(<TransactionHistory publicKey="NOT_VALID" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key');
    expect(horizon.operationsCall).not.toHaveBeenCalled();
  });

  it('distinguishes Receive, Send, Account Created (+), and Account Funded (-)', async () => {
    horizon.operationsCall.mockResolvedValueOnce({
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

    for (const row of rows) {
      const icon = row.querySelector('.loom-badge svg');
      expect(icon).toBeTruthy();
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('defaults the heading to h3 and supports a custom heading level', async () => {
    horizon.operationsCall.mockResolvedValue({ records: [] });
    const { rerender } = render(<TransactionHistory publicKey={myKey} />);

    expect(
      await screen.findByRole('heading', { name: 'Recent Transactions', level: 3 }),
    ).toBeTruthy();

    rerender(<TransactionHistory publicKey={myKey} headingLevel={5} />);
    expect(screen.getByRole('heading', { name: 'Recent Transactions', level: 5 }).tagName).toBe(
      'H5',
    );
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

    horizon.operationsCall.mockResolvedValueOnce({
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
    const region = document.querySelector('[aria-live="polite"]');
    expect(region?.textContent).toBe('');
    const loadMoreBtn = screen.getByRole('button', { name: 'Load More' });
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(screen.getAllByTestId('tx-row')).toHaveLength(3);
      expect(region?.textContent).toBe('1 more transaction loaded');
    });
    expect(nextMock).toHaveBeenCalledTimes(1);
  });

  it('renders error alert when Horizon request fails', async () => {
    horizon.operationsCall.mockRejectedValueOnce(new Error('Rate limited'));
    render(<TransactionHistory publicKey={myKey} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Rate limited');
  });

  it('renders empty state, neutral operations, and Load More error handling', async () => {
    horizon.operationsCall.mockResolvedValueOnce({ records: [] });
    render(<TransactionHistory publicKey={myKey} />);
    expect(await screen.findByText('No recent transactions found.')).toBeTruthy();

    cleanup();
    const failingNext = vi.fn().mockRejectedValueOnce(new Error('Pagination failed'));
    horizon.operationsCall.mockResolvedValueOnce({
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

describe('TransactionHistory accessibility', () => {
  const records = ['a', 'b', 'c'].map((id, i) => ({
    id,
    type: 'payment',
    from: otherKey,
    to: myKey,
    amount: String(i + 1),
    asset_type: 'native',
    created_at: '2026-10-01T10:00:00Z',
  }));

  beforeEach(() => {
    vi.clearAllMocks();
    horizon.reset();
    horizon.operationsCall.mockResolvedValue({ records });
  });

  afterEach(() => {
    cleanup();
  });

  it('exposes a caption and column headers with scope="col"', async () => {
    render(<TransactionHistory publicKey={myKey} />);
    const table = await screen.findByRole('table');
    expect(table.querySelector('caption')?.textContent).toContain('Recent transactions');
    const headers = screen.getAllByRole('columnheader');
    expect(headers).toHaveLength(5);
    headers.forEach((th) => expect(th.getAttribute('scope')).toBe('col'));
  });

  it('keeps rows out of the tab order when no row action is provided', async () => {
    render(<TransactionHistory publicKey={myKey} />);
    const rows = await screen.findAllByTestId('tx-row');
    rows.forEach((row) => expect(row.hasAttribute('tabindex')).toBe(false));
  });

  it('uses a roving tabindex and moves focus with arrow, Home and End keys', async () => {
    render(<TransactionHistory publicKey={myKey} onRowActivate={vi.fn()} />);
    const rows = await screen.findAllByTestId('tx-row');
    expect(rows.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);

    await act(async () => {
      rows[0]?.focus();
    });
    await act(async () => {
      fireEvent.keyDown(rows[0] as HTMLElement, { key: 'ArrowDown' });
    });
    expect(document.activeElement).toBe(rows[1]);
    expect(rows.map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);

    await act(async () => {
      fireEvent.keyDown(rows[1] as HTMLElement, { key: 'End' });
    });
    expect(document.activeElement).toBe(rows[2]);

    await act(async () => {
      fireEvent.keyDown(rows[2] as HTMLElement, { key: 'ArrowDown' });
    });
    expect(document.activeElement).toBe(rows[2]);

    await act(async () => {
      fireEvent.keyDown(rows[2] as HTMLElement, { key: 'ArrowUp' });
    });
    expect(document.activeElement).toBe(rows[1]);

    await act(async () => {
      fireEvent.keyDown(rows[1] as HTMLElement, { key: 'Home' });
    });
    expect(document.activeElement).toBe(rows[0]);
  });

  it('activates the focused row with Enter and Space', async () => {
    const onRowActivate = vi.fn();
    render(<TransactionHistory publicKey={myKey} onRowActivate={onRowActivate} />);
    const rows = await screen.findAllByTestId('tx-row');

    fireEvent.keyDown(rows[1] as HTMLElement, { key: 'Enter' });
    fireEvent.keyDown(rows[2] as HTMLElement, { key: ' ' });
    fireEvent.keyDown(rows[0] as HTMLElement, { key: 'a' });

    expect(onRowActivate).toHaveBeenCalledTimes(2);
    expect(onRowActivate.mock.calls[0]?.[0]).toMatchObject({ id: 'b', amount: '2.0000000' });
    expect(onRowActivate.mock.calls[1]?.[0]).toMatchObject({ id: 'c', amount: '3.0000000' });
  });
});

describe('TransactionHistory expandable rows (#101) and export (#102)', () => {
  const issuerKey = Keypair.random().publicKey();
  const txHash1 = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const txHash2 = 'ffeeddccbbaa99887766554433221100ffeeddccbbaa99887766554433221100';

  const richRecords = [
    {
      id: 'op-101',
      created_at: '2026-10-01T10:00:00Z',
      type: 'payment',
      source_account: otherKey,
      from: otherKey,
      to: myKey,
      amount: '50.0000000',
      asset_type: 'credit_alphanum4',
      asset_code: 'USDC',
      asset_issuer: issuerKey,
      transaction_hash: txHash1,
      paging_token: '1010001',
      memo: 'Invoice #99',
      memo_type: 'text',
    },
    {
      id: 'op-102',
      created_at: '2026-10-02T11:00:00Z',
      type: 'payment',
      source_account: myKey,
      from: myKey,
      to: otherKey,
      amount: '12.5000000',
      asset_type: 'native',
      transaction_hash: txHash2,
      paging_token: '1020002',
      memo: '=CMD("evil")',
      memo_type: 'text',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    horizon.reset();
    horizon.operationsCall.mockResolvedValue({ records: richRecords });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('toggles individual row detail panels via click and keyboard and exposes copy actions', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<TransactionHistory publicKey={myKey} expandableRows />);
    const rows = await screen.findAllByTestId('tx-row');
    expect(rows).toHaveLength(2);
    expect(screen.queryByTestId('tx-detail-row')).toBeNull();

    const toggles = screen.getAllByRole('button', { name: 'Expand transaction details' });
    expect(toggles).toHaveLength(2);
    expect(toggles[0]?.getAttribute('aria-expanded')).toBe('false');
    expect(toggles[0]?.getAttribute('aria-controls')).toBe('loom-tx-detail-op-101');

    fireEvent.click(toggles[0] as HTMLElement);
    expect(toggles[0]?.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByTestId('tx-row')).toHaveLength(2);

    const detailRow = screen.getByTestId('tx-detail-row');
    expect(detailRow.textContent).toContain(txHash1);
    expect(detailRow.textContent).toContain(otherKey);
    expect(detailRow.textContent).toContain(issuerKey);
    expect(detailRow.textContent).toContain('1010001');
    expect(detailRow.textContent).toContain('Invoice #99');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy transaction hash' }));
    });
    expect(writeText).toHaveBeenCalledWith(txHash1);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy counterparty address' }));
    });
    expect(writeText).toHaveBeenCalledWith(otherKey);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy asset issuer' }));
    });
    expect(writeText).toHaveBeenCalledWith(issuerKey);

    // Toggle second row via keyboard Enter on the row element
    fireEvent.keyDown(rows[1] as HTMLElement, { key: 'Enter' });
    expect(screen.getAllByTestId('tx-detail-row')).toHaveLength(2);

    // Collapse first row via Space
    fireEvent.keyDown(rows[0] as HTMLElement, { key: ' ' });
    expect(screen.getAllByTestId('tx-detail-row')).toHaveLength(1);
    expect(screen.getByTestId('tx-detail-row').textContent).toContain(txHash2);
  });

  it('exports neutralized CSV and formatted JSON and revokes object URLs', async () => {
    const capturedBlobs: Blob[] = [];
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
      capturedBlobs.push(obj as Blob);
      return `blob:test-${capturedBlobs.length}`;
    });
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const downloadedNames: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedNames.push(this.download);
    });

    render(<TransactionHistory publicKey={myKey} enableExport exportFilename="treasury-q4" />);
    await screen.findAllByTestId('tx-row');

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));

    expect(createObjectURL).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-1');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-2');
    expect(downloadedNames).toEqual(['treasury-q4.csv', 'treasury-q4.json']);

    const csvText = await capturedBlobs[0].text();
    expect(csvText).toContain('ID,Date,Type,Direction,Asset,Amount,Counterparty');
    expect(csvText).toContain(',50.0000000,');
    expect(csvText).toContain(',-12.5000000,');
    expect(csvText).toContain(`"'=CMD(""evil"")"`);

    const jsonData = JSON.parse(await capturedBlobs[1].text()) as Array<{
      id: string;
      transactionHash: string;
    }>;
    expect(jsonData).toHaveLength(2);
    expect(jsonData[0]?.transactionHash).toBe(txHash1);
    expect(jsonData[1]?.transactionHash).toBe(txHash2);
  });
});
