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
        accounts() {
          return { accountId: () => ({ call: state.callMock }) };
        }
      },
    },
  };
});

// Rows call truncateKey(issuer) while rendering, so the spy counts row renders.
vi.mock('../../utils/format', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/format')>();
  return { ...actual, truncateKey: vi.fn(actual.truncateKey) };
});

import { BalanceCard } from '../BalanceCard';
import { truncateKey } from '../../utils/format';

const accountKey = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();

function trustlines(count: number) {
  return [
    { asset_type: 'native', balance: '100.0000000' },
    ...Array.from({ length: count - 1 }, (_, i) => ({
      asset_type: 'credit_alphanum12',
      asset_code: `TOKEN${i + 1}`,
      asset_issuer: issuer,
      balance: `${i + 1}.0000000`,
    })),
  ];
}

/** Number of truncateKey calls made for row issuers (the header truncates the account key). */
function rowRenders(): number {
  return vi.mocked(truncateKey).mock.calls.filter(([key]) => key === issuer).length;
}

describe('BalanceCard with large datasets', () => {
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    state.callMock.mockReset();
    vi.mocked(truncateKey).mockClear();
    consoleError = vi.spyOn(console, 'error');
  });

  afterEach(() => {
    cleanup();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('renders every one of 500 rows when virtualized is omitted', async () => {
    state.callMock.mockResolvedValueOnce({ balances: trustlines(500) });
    render(<BalanceCard publicKey={accountKey} />);

    expect(await screen.findByText('TOKEN499')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(500);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.getAllByRole('listitem')[0].getAttribute('aria-setsize')).toBeNull();
  });

  it('renders only the visible rows plus overscan for 500 trustlines', async () => {
    state.callMock.mockResolvedValueOnce({ balances: trustlines(500) });
    render(<BalanceCard publicKey={accountKey} virtualized maxHeight={280} />);

    const viewport = await screen.findByRole('region', { name: 'Balances (500)' });
    const rows = within(viewport).getAllByRole('listitem');
    // 280px / 56px = 5 visible rows, +1 partial row, +5 overscan below.
    expect(rows).toHaveLength(11);
    expect(rows[0].textContent).toContain('XLM');
    expect(rows[0].getAttribute('aria-posinset')).toBe('1');
    expect(rows[0].getAttribute('aria-setsize')).toBe('500');
    expect(rows[0].style.height).toBe('56px');

    // The list reserves the height of the rows it skipped, so the scrollbar is right.
    const list = within(viewport).getByRole('list');
    expect(list.style.paddingTop).toBe('0px');
    expect(list.style.paddingBottom).toBe(`${(500 - 11) * 56}px`);
  });

  it('swaps in the rows for the new scroll position', async () => {
    state.callMock.mockResolvedValueOnce({ balances: trustlines(500) });
    render(<BalanceCard publicKey={accountKey} virtualized maxHeight={280} />);

    const viewport = await screen.findByRole('region', { name: 'Balances (500)' });
    viewport.scrollTop = 495 * 56;
    fireEvent.scroll(viewport);

    const rows = within(viewport).getAllByRole('listitem');
    expect(rows[rows.length - 1].textContent).toContain('TOKEN499');
    expect(rows[rows.length - 1].getAttribute('aria-posinset')).toBe('500');
    expect(screen.queryByText('XLM')).toBeNull();
    expect(rows.length).toBeLessThan(20);
    expect(within(viewport).getByRole('list').style.paddingBottom).toBe('0px');
  });

  it('keeps the list keyboard reachable as a labelled scroll region', async () => {
    state.callMock.mockResolvedValueOnce({ balances: trustlines(500) });
    render(<BalanceCard publicKey={accountKey} virtualized />);

    const viewport = await screen.findByRole('region', { name: 'Balances (500)' });
    expect(viewport.tabIndex).toBe(0);
    expect(viewport.style.maxHeight).toBe('320px');
    viewport.focus();
    expect(document.activeElement).toBe(viewport);
  });

  it.each([
    ['without virtualization', false],
    ['with virtualization', true],
  ])('does not re-render balance rows when Copy is clicked (%s)', async (_label, virtualized) => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    state.callMock.mockResolvedValueOnce({ balances: trustlines(200) });
    render(<BalanceCard publicKey={accountKey} virtualized={virtualized} />);

    await screen.findByText('TOKEN1');
    expect(rowRenders()).toBeGreaterThan(0);
    vi.mocked(truncateKey).mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Copy public key' }));
    await waitFor(() => {
      expect(screen.getByText('Copied!')).toBeTruthy();
    });

    expect(rowRenders()).toBe(0);
  });
});
