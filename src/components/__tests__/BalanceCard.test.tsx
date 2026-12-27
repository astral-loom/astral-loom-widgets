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

import { BalanceCard } from '../BalanceCard';

const validKey = Keypair.random().publicKey();
const validIssuer = Keypair.random().publicKey();

describe('BalanceCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    horizon.reset();
  });

  afterEach(() => {
    cleanup();
  });

  it('retries a throttled account read and clears retries on unmount', async () => {
    vi.useFakeTimers();
    try {
      horizon.accountCall
        .mockRejectedValueOnce({ response: { status: 429 } })
        .mockResolvedValueOnce({ balances: [{ asset_type: 'native', balance: '4.0000000' }] })
        .mockRejectedValueOnce({ status: 503 });
      const view = render(<BalanceCard publicKey={validKey} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(horizon.accountCall).toHaveBeenCalledTimes(2);
      expect(screen.getByText(/XLM/)).toBeTruthy();
      view.rerender(
        <BalanceCard publicKey={validKey} network="mainnet" horizonUrl="https://other.example" />,
      );
      await act(async () => {});
      expect(vi.getTimerCount()).toBe(1);
      view.unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      horizon.accountCall.mockReset();
      vi.useRealTimers();
    }
  });

  it('shows an accessible error when publicKey is empty or invalid without calling Horizon', () => {
    render(<BalanceCard publicKey="" />);
    expect(screen.getByRole('alert').textContent).toContain('No Stellar public key');
    expect(horizon.accountCall).not.toHaveBeenCalled();

    cleanup();
    render(<BalanceCard publicKey="INVALID_KEY" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key');
    expect(horizon.accountCall).not.toHaveBeenCalled();
  });

  it('renders native, issued, and LP balances from Horizon', async () => {
    horizon.accountCall.mockResolvedValueOnce({
      balances: [
        { asset_type: 'native', balance: '100.5000000' },
        {
          asset_type: 'credit_alphanum4',
          asset_code: 'USDC',
          asset_issuer: validIssuer,
          balance: '42.0000000',
        },
        {
          asset_type: 'liquidity_pool_shares',
          liquidity_pool_id: 'pool1234567890',
          balance: '5.0000000',
        },
      ],
    });

    render(<BalanceCard publicKey={validKey} network="testnet" />);

    expect(await screen.findByText('XLM')).toBeTruthy();
    expect(screen.getByText('100.5000000')).toBeTruthy();
    expect(screen.getByText('USDC')).toBeTruthy();
    expect(screen.getByText('LP Shares')).toBeTruthy();
    expect(horizon.lastUrl).toBe('https://horizon-testnet.stellar.org');

    const networkIcon = document.querySelector('.loom-network-pill svg');
    expect(networkIcon).toBeTruthy();
    expect(networkIcon?.getAttribute('aria-hidden')).toBe('true');
  });

  it('defaults the heading to h3 and supports a custom heading level', async () => {
    horizon.accountCall.mockResolvedValueOnce({ balances: [] });
    const { rerender } = render(<BalanceCard publicKey={validKey} />);

    expect(await screen.findByRole('heading', { name: 'Account Balance', level: 3 })).toBeTruthy();

    rerender(<BalanceCard publicKey={validKey} headingLevel={1} />);
    expect(screen.getByRole('heading', { name: 'Account Balance', level: 1 }).tagName).toBe('H1');
  });

  it('copies the full public key to the clipboard when Copy is clicked', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    horizon.accountCall.mockResolvedValueOnce({ balances: [] });
    render(<BalanceCard publicKey={validKey} />);

    await screen.findByText('No balances found.');
    const region = document.querySelector('[aria-live="polite"]');
    expect(region?.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Copy public key' }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(validKey);
      expect(screen.getByText('Copied!')).toBeTruthy();
      expect(region?.textContent).toBe('Public key copied to clipboard');
    });
  });

  it('renders Horizon errors in an alert box and ignores late resolutions after unmount', async () => {
    horizon.accountCall.mockRejectedValueOnce(new Error('Horizon unavailable'));
    render(<BalanceCard publicKey={validKey} network="mainnet" />);

    expect((await screen.findByRole('alert')).textContent).toContain('Horizon unavailable');
    expect(horizon.lastUrl).toBe('https://horizon.stellar.org');

    cleanup();

    let resolvePending!: (val: { balances: unknown[] }) => void;
    horizon.accountCall.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePending = resolve;
      }),
    );

    const { unmount } = render(<BalanceCard publicKey={validKey} />);
    unmount();
    resolvePending({ balances: [{ asset_type: 'native', balance: '1' }] });
    await Promise.resolve();
  });
});
