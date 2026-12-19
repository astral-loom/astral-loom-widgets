import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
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
                limit: () => ({ call: state.callMock }),
              }),
            }),
          };
        }
      },
    },
  };
});

// Rows call truncateKey(counterparty) while rendering, so the spy counts row renders.
vi.mock('../../primitives', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../primitives')>();
  return { ...actual, truncateKey: vi.fn(actual.truncateKey) };
});

import { TransactionHistory } from '../TransactionHistory';
import { truncateKey } from '../../primitives';

const accountKey = Keypair.random().publicKey();
const counterparty = Keypair.random().publicKey();

const PAGE_SIZE = 100;
const PAGE_COUNT = 5;

interface Page {
  records: unknown[];
  next?: () => Promise<Page>;
}

/** Builds PAGE_COUNT linked Horizon pages of PAGE_SIZE payments (500 operations in total). */
function pagedHistory(): Page {
  const pages: Page[] = Array.from({ length: PAGE_COUNT }, (_, p) => ({
    records: Array.from({ length: PAGE_SIZE }, (_, i) => {
      const n = p * PAGE_SIZE + i + 1;
      return {
        id: `op-${n}`,
        created_at: '2026-12-01T10:00:00Z',
        type: 'payment',
        source_account: counterparty,
        from: counterparty,
        to: accountKey,
        amount: `${n}.0000000`,
        asset_type: 'native',
      };
    }),
  }));
  pages.forEach((page, p) => {
    page.next = () => Promise.resolve(pages[p + 1] ?? { records: [] });
  });
  return pages[0];
}

/** Clicks Load More until all PAGE_COUNT pages are in, waiting for each page to land. */
async function loadAllPages(loadedCount: () => number): Promise<void> {
  for (let loaded = PAGE_SIZE; loaded < PAGE_SIZE * PAGE_COUNT; loaded += PAGE_SIZE) {
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    await waitFor(() => {
      expect(loadedCount()).toBe(loaded + PAGE_SIZE);
    });
  }
}

function loadedRows(virtualized: boolean): number {
  if (!virtualized) return screen.getAllByTestId('tx-row').length;
  return Number(screen.getByRole('table').getAttribute('aria-rowcount')) - 1;
}

/** Number of truncateKey calls made for row counterparties. */
function rowRenders(): number {
  return vi.mocked(truncateKey).mock.calls.filter(([key]) => key === counterparty).length;
}

describe('TransactionHistory with large datasets', () => {
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    state.callMock.mockReset();
    state.callMock.mockImplementation(() => Promise.resolve(pagedHistory()));
    vi.mocked(truncateKey).mockClear();
    consoleError = vi.spyOn(console, 'error');
  });

  afterEach(() => {
    cleanup();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('renders all 500 paginated rows when virtualized is omitted', async () => {
    render(<TransactionHistory publicKey={accountKey} limit={PAGE_SIZE} />);
    await screen.findAllByTestId('tx-row');
    await loadAllPages(() => screen.getAllByTestId('tx-row').length);

    expect(screen.getAllByTestId('tx-row')).toHaveLength(500);
    expect(screen.queryByRole('region', { name: /Recent transactions \(/ })).toBeNull();
    expect(screen.getByRole('table').getAttribute('aria-rowcount')).toBeNull();
  });

  it('keeps only the visible rows in the DOM across 500 paginated operations', async () => {
    render(
      <TransactionHistory publicKey={accountKey} limit={PAGE_SIZE} virtualized maxHeight={410} />,
    );
    await screen.findByRole('region', { name: 'Recent transactions (100)' });
    // aria-rowcount counts the header row too.
    await loadAllPages(() => Number(screen.getByRole('table').getAttribute('aria-rowcount')) - 1);

    const viewport = screen.getByRole('region', { name: 'Recent transactions (500)' });
    const table = within(viewport).getByRole('table');
    expect(table.getAttribute('aria-rowcount')).toBe('501');

    // 410px / 41px = 10 visible rows, +1 partial row, +5 overscan below.
    const rows = within(viewport).getAllByTestId('tx-row');
    expect(rows).toHaveLength(16);
    expect(rows[0].getAttribute('aria-rowindex')).toBe('2');
    expect(rows[0].textContent).toContain('+1.0000000');
    expect(rows[0].style.height).toBe('41px');
    expect(within(table).getAllByRole('row')[0].getAttribute('aria-rowindex')).toBe('1');

    viewport.scrollTop = 250 * 41;
    fireEvent.scroll(viewport);

    const scrolled = within(viewport).getAllByTestId('tx-row');
    expect(scrolled.length).toBeLessThan(25);
    // Row 251 (operation #251) is the first fully visible row; 5 overscan rows sit above it.
    expect(scrolled[0].getAttribute('aria-rowindex')).toBe(String(245 + 2));
    expect(scrolled[0].textContent).toContain('+246.0000000');
    expect(screen.queryByText('+1.0000000')).toBeNull();

    // Spacer rows stand in for the skipped rows and are hidden from assistive tech.
    const spacers = table.querySelectorAll('tr.loom-virtual-spacer');
    expect(spacers).toHaveLength(2);
    spacers.forEach((spacer) => expect(spacer.getAttribute('aria-hidden')).toBe('true'));
    expect((spacers[0] as HTMLElement).style.height).toBe(`${245 * 41}px`);
  });

  it('keeps the table and Load More reachable by keyboard when virtualized', async () => {
    render(<TransactionHistory publicKey={accountKey} limit={PAGE_SIZE} virtualized />);

    const viewport = await screen.findByRole('region', { name: 'Recent transactions (100)' });
    expect(viewport.tabIndex).toBe(0);
    expect(viewport.style.maxHeight).toBe('480px');
    viewport.focus();
    expect(document.activeElement).toBe(viewport);

    const loadMore = screen.getByRole('button', { name: 'Load More' });
    loadMore.focus();
    expect(document.activeElement).toBe(loadMore);
  });

  it.each([
    ['without virtualization', false, PAGE_SIZE],
    // The appended page lands below the visible window, so no new row renders either.
    ['with virtualization', true, 0],
  ])(
    'renders only newly loaded rows on Load More (%s)',
    async (_label, virtualized, expectedRowRenders) => {
      render(
        <TransactionHistory publicKey={accountKey} limit={PAGE_SIZE} virtualized={virtualized} />,
      );
      await screen.findAllByTestId('tx-row');
      expect(rowRenders()).toBeGreaterThan(0);
      vi.mocked(truncateKey).mockClear();

      fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
      await waitFor(() => {
        expect(loadedRows(virtualized)).toBe(200);
      });

      expect(rowRenders()).toBe(expectedRowRenders);
    },
  );
});
