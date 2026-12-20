import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, cleanup } from '@testing-library/react';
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
import { TransactionHistory } from '../TransactionHistory';
import { OfflineNotice } from '../OfflineNotice';

const key = Keypair.random().publicKey();

function setOnLine(value: boolean) {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
}

describe('offline detection and reconnect retry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    horizon.reset();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('OfflineNotice is a polite status region', () => {
    render(<OfflineNotice />);
    expect(screen.getByRole('status').textContent).toContain('offline');
  });

  it('BalanceCard shows the notice only while offline', async () => {
    horizon.accountCall.mockResolvedValue({
      balances: [{ asset_type: 'native', balance: '1.0000000' }],
    });
    render(<BalanceCard publicKey={key} />);
    await screen.findByText(/XLM/);
    expect(screen.queryByText(/You are offline/)).toBeNull();
    setOnLine(false);
    expect(screen.getByText(/You are offline/)).toBeTruthy();
    setOnLine(true);
    expect(screen.queryByText(/You are offline/)).toBeNull();
  });

  it('BalanceCard retries once on reconnect when retryOnReconnect is set', async () => {
    horizon.accountCall
      .mockRejectedValueOnce(new Error('Horizon unavailable'))
      .mockResolvedValueOnce({ balances: [{ asset_type: 'native', balance: '9.0000000' }] });
    render(<BalanceCard publicKey={key} retryOnReconnect />);
    await screen.findByText('Horizon unavailable');
    setOnLine(false);
    expect(horizon.accountCall).toHaveBeenCalledTimes(1);
    setOnLine(true);
    await screen.findByText(/XLM/);
    expect(horizon.accountCall).toHaveBeenCalledTimes(2);
  });

  it('BalanceCard does not retry on reconnect by default', async () => {
    horizon.accountCall.mockRejectedValue(new Error('Horizon unavailable'));
    render(<BalanceCard publicKey={key} />);
    await screen.findByText('Horizon unavailable');
    setOnLine(false);
    setOnLine(true);
    await act(async () => {});
    expect(horizon.accountCall).toHaveBeenCalledTimes(1);
  });

  it('TransactionHistory retries once on reconnect when retryOnReconnect is set', async () => {
    horizon.operationsCall
      .mockRejectedValueOnce(new Error('Horizon unavailable'))
      .mockResolvedValueOnce({ records: [] });
    render(<TransactionHistory publicKey={key} retryOnReconnect />);
    await screen.findByText(/Horizon unavailable/);
    setOnLine(false);
    expect(screen.getByText(/You are offline/)).toBeTruthy();
    setOnLine(true);
    await waitFor(() => expect(screen.getByText(/No recent transactions/)).toBeTruthy());
    expect(horizon.operationsCall).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/You are offline/)).toBeNull();
  });

  it('TransactionHistory does not retry on reconnect by default', async () => {
    horizon.operationsCall.mockRejectedValue(new Error('Horizon unavailable'));
    render(<TransactionHistory publicKey={key} />);
    await screen.findByText(/Horizon unavailable/);
    setOnLine(false);
    setOnLine(true);
    await act(async () => {});
    expect(horizon.operationsCall).toHaveBeenCalledTimes(1);
  });
});
