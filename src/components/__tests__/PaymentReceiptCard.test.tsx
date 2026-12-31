import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { STELLAR_KEYS } from '../../test-utils/stellar-mocks';
import { PaymentReceiptCard } from '../PaymentReceiptCard';

const HASH = 'ab12'.repeat(16);
const FROM = STELLAR_KEYS.testnet.counterparty;
const TO = STELLAR_KEYS.testnet.account;
const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const controlled = {
  hash: HASH,
  status: 'success' as const,
  network: 'testnet' as const,
  from: FROM,
  to: TO,
  amount: '10.5000000',
  assetCode: 'XLM',
  feeStroops: 100,
  ledger: 1234567,
  timestamp: '2026-06-15T10:30:00Z',
  memo: 'Order 42',
};

const txBody = {
  hash: HASH,
  successful: true,
  ledger: 1234567,
  created_at: '2026-06-15T10:30:00Z',
  fee_charged: '100',
  memo_type: 'text',
  memo: 'Order 42',
};

const opsBody = {
  _embedded: {
    records: [
      {
        type: 'payment',
        from: FROM,
        to: TO,
        amount: '10.5000000',
        asset_type: 'native',
        source_account: FROM,
      },
    ],
  },
};

function routeFetch(tx: Response, ops: Response = jsonResponse(200, opsBody)): void {
  fetchMock.mockImplementation((url: string) =>
    Promise.resolve(url.includes('/operations') ? ops.clone() : tx.clone()),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** jsdom does not implement window.print, so install a spy for the test. */
function stubPrint() {
  const print = vi.fn();
  Object.defineProperty(window, 'print', { value: print, configurable: true, writable: true });
  return print;
}

describe('PaymentReceiptCard (controlled)', () => {
  it('renders the receipt fields', () => {
    render(<PaymentReceiptCard {...controlled} />);
    expect(screen.getByText('Payment receipt')).toBeTruthy();
    expect(screen.getByText('Confirmed')).toBeTruthy();
    expect(screen.getByText('10.5 XLM')).toBeTruthy();
    expect(screen.getByText(FROM)).toBeTruthy();
    expect(screen.getByText(TO)).toBeTruthy();
    expect(screen.getByText(HASH)).toBeTruthy();
    expect(screen.getByText('Order 42')).toBeTruthy();
    expect(screen.getByText('0.00001 XLM')).toBeTruthy();
    expect(screen.getByText('1234567')).toBeTruthy();
    expect(screen.getByText('Testnet')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows a failed status', () => {
    render(<PaymentReceiptCard {...controlled} status="failed" />);
    expect(screen.getByText('Failed')).toBeTruthy();
  });

  it('links to Stellar Expert on testnet and mainnet but not futurenet', () => {
    const view = render(<PaymentReceiptCard {...controlled} />);
    const link = screen.getByRole('link', { name: 'View on Stellar Expert' });
    expect(link.getAttribute('href')).toBe(`https://stellar.expert/explorer/testnet/tx/${HASH}`);
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');

    view.rerender(<PaymentReceiptCard {...controlled} network="mainnet" />);
    expect(screen.getByRole('link', { name: 'View on Stellar Expert' }).getAttribute('href')).toBe(
      `https://stellar.expert/explorer/public/tx/${HASH}`,
    );

    view.rerender(<PaymentReceiptCard {...controlled} network="futurenet" />);
    expect(screen.queryByRole('link', { name: 'View on Stellar Expert' })).toBeNull();
  });

  it('copies the hash, announces it, and resets after a delay', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<PaymentReceiptCard {...controlled} />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy hash' }));
    });
    expect(writeText).toHaveBeenCalledWith(HASH);
    expect(screen.getByText('Transaction hash copied to clipboard.')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.queryByText('Transaction hash copied to clipboard.')).toBeNull();
  });

  it('clears the copy timer when unmounted', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const view = render(<PaymentReceiptCard {...controlled} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy hash' }));
    });
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('announces when copying fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<PaymentReceiptCard {...controlled} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy hash' }));
    });
    expect(screen.getByText(/Could not copy/)).toBeTruthy();
  });

  it('prints through window.print', () => {
    const print = stubPrint();
    render(<PaymentReceiptCard {...controlled} />);
    fireEvent.click(screen.getByRole('button', { name: 'Print receipt' }));
    expect(print).toHaveBeenCalledTimes(1);
  });
});

describe('PaymentReceiptCard (Horizon lookup)', () => {
  it('rejects an invalid hash without fetching', () => {
    render(<PaymentReceiptCard txHash="not-a-hash" network="testnet" />);
    expect(screen.getByRole('alert').textContent).toMatch(/64-character hexadecimal/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads a transaction and its transfer from Horizon', async () => {
    routeFetch(jsonResponse(200, txBody));
    render(<PaymentReceiptCard txHash={HASH} network="testnet" />);
    expect(screen.getByRole('status').textContent).toMatch(/Loading receipt/);
    expect(await screen.findByText('Payment receipt')).toBeTruthy();
    expect(screen.getByText('10.5 XLM')).toBeTruthy();
    expect(screen.getByText(FROM)).toBeTruthy();
    expect(screen.getByText(TO)).toBeTruthy();
    expect(screen.getByText('Order 42')).toBeTruthy();
    expect(screen.getByText('Confirmed')).toBeTruthy();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      `https://horizon-testnet.stellar.org/transactions/${HASH}`,
    );
  });

  it('marks an unsuccessful transaction as failed', async () => {
    routeFetch(jsonResponse(200, { ...txBody, successful: false }));
    render(<PaymentReceiptCard txHash={HASH} network="testnet" />);
    expect(await screen.findByText('Failed')).toBeTruthy();
  });

  it('uses a custom Horizon URL', async () => {
    routeFetch(jsonResponse(200, txBody));
    render(
      <PaymentReceiptCard
        txHash={HASH}
        network="testnet"
        horizonUrl="https://horizon.example.test/"
      />,
    );
    await screen.findByText('Payment receipt');
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      `https://horizon.example.test/transactions/${HASH}`,
    );
  });

  it('shows a clean message for a 404', async () => {
    routeFetch(jsonResponse(404, { title: 'Resource Missing' }));
    render(<PaymentReceiptCard txHash={HASH} network="testnet" />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/not found/i);
  });

  it('shows a clean message for other HTTP errors', async () => {
    routeFetch(jsonResponse(500, {}));
    render(<PaymentReceiptCard txHash={HASH} network="testnet" />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/HTTP 500/);
  });

  it('shows a clean message when the network fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<PaymentReceiptCard txHash={HASH} network="testnet" />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Could not reach Horizon/);
  });

  it('still renders the receipt when the operations lookup fails', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes('/operations')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(jsonResponse(200, txBody)),
    );
    render(<PaymentReceiptCard txHash={HASH} network="testnet" />);
    expect(await screen.findByText('Payment receipt')).toBeTruthy();
    expect(screen.queryByText('10.5 XLM')).toBeNull();
  });

  it('aborts the request when unmounted', async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    const view = render(<PaymentReceiptCard txHash={HASH} network="testnet" />);
    await waitFor(() => expect(signal).toBeDefined());
    expect(signal?.aborted).toBe(false);
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });
});
