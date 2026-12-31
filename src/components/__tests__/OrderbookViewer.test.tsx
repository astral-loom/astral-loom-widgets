import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { STELLAR_KEYS } from '../../test-utils/stellar-mocks';
import { OrderbookViewer } from '../OrderbookViewer';

type Sdk = typeof import('@stellar/stellar-sdk');

const mocks = vi.hoisted(() => ({
  call: vi.fn(),
  limit: 0,
  url: '',
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<Sdk>();
  class MockServer {
    constructor(url: string) {
      mocks.url = url;
    }
    orderbook() {
      const chain = {
        limit: (value: number) => {
          mocks.limit = value;
          return chain;
        },
        call: () => mocks.call(),
      };
      return chain;
    }
  }
  return { ...actual, Horizon: { ...actual.Horizon, Server: MockServer } };
});

const selling = { code: 'XLM' };
const buying = { code: 'USDC', issuer: STELLAR_KEYS.testnet.issuer };

const book = {
  bids: [
    { price: '0.8500000', amount: '100.0000000' },
    { price: '0.9000000', amount: '100.0000000' },
  ],
  asks: [{ price: '1.1000000', amount: '50.0000000' }],
};

beforeEach(() => {
  mocks.call.mockReset();
  mocks.limit = 0;
  mocks.url = '';
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('OrderbookViewer', () => {
  it('renders bids and asks with proportional cumulative depth bars', async () => {
    mocks.call.mockResolvedValue(book);
    const { container } = render(<OrderbookViewer selling={selling} buying={buying} />);
    await screen.findByText('Bids');
    const rows = Array.from(container.querySelectorAll('.loom-orderbook-row'));
    // Bids are sorted best (highest) first: 0.9 then 0.85, then the single ask.
    expect(rows.map((row) => row.getAttribute('data-depth'))).toEqual(['50', '100', '25']);
    expect(rows[0]?.textContent).toContain('0.9');
  });

  it('computes the mid price and the spread in basis points', async () => {
    mocks.call.mockResolvedValue(book);
    render(<OrderbookViewer selling={selling} buying={buying} />);
    expect(await screen.findByText('2000.00 bps')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
  });

  it('handles a one-sided orderbook', async () => {
    mocks.call.mockResolvedValue({ bids: book.bids, asks: [] });
    render(<OrderbookViewer selling={selling} buying={buying} />);
    expect(await screen.findByText('No asks')).toBeTruthy();
    expect(screen.getAllByText('-')).toHaveLength(2);
  });

  it('handles a completely empty orderbook', async () => {
    mocks.call.mockResolvedValue({ bids: [], asks: [] });
    render(<OrderbookViewer selling={selling} buying={buying} />);
    expect(await screen.findByText('No open orders for this pair.')).toBeTruthy();
  });

  it('calls onSelectPrice with the raw price when a level is clicked', async () => {
    mocks.call.mockResolvedValue(book);
    const onSelectPrice = vi.fn();
    render(<OrderbookViewer selling={selling} buying={buying} onSelectPrice={onSelectPrice} />);
    const bid = await screen.findByRole('button', { name: 'Select bid price 0.9' });
    expect(bid.tagName).toBe('BUTTON');
    fireEvent.click(bid);
    expect(onSelectPrice).toHaveBeenCalledWith('0.9000000');
    fireEvent.click(screen.getByRole('button', { name: 'Select ask price 1.1' }));
    expect(onSelectPrice).toHaveBeenLastCalledWith('1.1000000');
  });

  it('shows a clean error when Horizon fails', async () => {
    mocks.call.mockRejectedValue(new Error('boom'));
    render(<OrderbookViewer selling={selling} buying={buying} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/could not load the orderbook/i);
  });

  it('rejects an invalid asset without calling Horizon', () => {
    render(<OrderbookViewer selling={{ code: 'USD' }} buying={buying} />);
    expect(screen.getByRole('alert').textContent).toMatch(/assets is invalid/i);
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it('passes the limit and the Horizon URL override through', async () => {
    mocks.call.mockResolvedValue(book);
    render(
      <OrderbookViewer
        selling={selling}
        buying={buying}
        limit={5}
        horizonUrl="https://horizon.example.test/"
      />,
    );
    await waitFor(() => expect(mocks.call).toHaveBeenCalledTimes(1));
    expect(mocks.limit).toBe(5);
    expect(mocks.url).toBe('https://horizon.example.test');
  });

  it('refreshes on an interval and clears its timer on unmount', async () => {
    vi.useFakeTimers();
    mocks.call.mockResolvedValue(book);
    const view = render(
      <OrderbookViewer selling={selling} buying={buying} refreshIntervalMs={1000} />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mocks.call).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(mocks.call).toHaveBeenCalledTimes(2);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(mocks.call).toHaveBeenCalledTimes(2);
  });
});
