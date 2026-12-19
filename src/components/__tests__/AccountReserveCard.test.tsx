import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  horizonUrl: '',
  callMock: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        constructor(url: string) {
          state.horizonUrl = url;
        }
        accounts() {
          return {
            accountId: () => ({
              call: state.callMock,
            }),
          };
        }
      },
    },
  };
});

import {
  AccountReserveCard,
  calculateReserveBreakdown,
  formatStroops,
  parseXlmToStroops,
} from '../AccountReserveCard';

const validKey = Keypair.random().publicKey();
const extraSignerKey = Keypair.random().publicKey();
const validIssuer = Keypair.random().publicKey();

describe('AccountReserveCard stroop arithmetic', () => {
  it('parses and formats XLM amounts without floating-point drift', () => {
    expect(parseXlmToStroops('0.1') + parseXlmToStroops('0.2')).toBe(parseXlmToStroops('0.3'));
    expect(formatStroops(parseXlmToStroops('0.1') + parseXlmToStroops('0.2'))).toBe('0.3');
    expect(formatStroops(parseXlmToStroops('123456789.0000001'))).toBe('123456789.0000001');
    expect(formatStroops(0n)).toBe('0');
  });

  it('calculates exact reserve, selling liabilities, sponsorships, and spendable balance', () => {
    const breakdown = calculateReserveBreakdown({
      id: validKey,
      subentry_count: 5,
      num_sponsoring: 2,
      num_sponsored: 1,
      balances: [
        {
          asset_type: 'native',
          balance: '10.1234567',
          buying_liabilities: '0.0000000',
          selling_liabilities: '1.1234567',
        },
        {
          asset_type: 'credit_alphanum4',
          asset_code: 'USDC',
          asset_issuer: validIssuer,
          balance: '50.0000000',
          limit: '1000.0000000',
          buying_liabilities: '0.0000000',
          selling_liabilities: '0.0000000',
          is_authorized: true,
          is_authorized_to_maintain_liabilities: true,
          is_clawback_enabled: false,
          last_modified_ledger: 1,
        },
      ],
      signers: [
        { key: validKey, weight: 1, type: 'ed25519_public_key' },
        { key: extraSignerKey, weight: 1, type: 'ed25519_public_key' },
      ],
      data_attr: {
        profile: 'dGVzdA==',
      },
    });

    // (2 + 5 + 2 - 1) * 0.5 XLM = 4 XLM
    expect(breakdown.minReserveStroops).toBe(40_000_000n);
    expect(breakdown.sellingLiabilitiesStroops).toBe(11_234_567n);
    // 10.1234567 - 4 - 1.1234567 = 5 XLM
    expect(breakdown.spendableStroops).toBe(50_000_000n);

    const byLabel = Object.fromEntries(breakdown.subentries.map((row) => [row.label, row]));
    expect(byLabel['Base Account'].count).toBe(2);
    expect(byLabel['Trustlines'].count).toBe(1);
    expect(byLabel['Signers'].count).toBe(1);
    expect(byLabel['Data'].count).toBe(1);
    expect(byLabel['Offers'].count).toBe(2); // 5 - 1 - 1 - 1
    expect(byLabel['Sponsoring'].count).toBe(2);
    expect(byLabel['Sponsored'].count).toBe(1);
    expect(byLabel['Sponsored'].reserveStroops).toBe(-5_000_000n);
  });

  it('clamps spendable XLM to 0 when reserves and liabilities exceed total balance', () => {
    const breakdown = calculateReserveBreakdown({
      id: validKey,
      subentry_count: 10,
      num_sponsoring: 0,
      num_sponsored: 0,
      balances: [
        {
          asset_type: 'native',
          balance: '2.0000000',
          buying_liabilities: '0.0000000',
          selling_liabilities: '0.5000000',
        },
      ],
      signers: [{ key: validKey, weight: 1, type: 'ed25519_public_key' }],
      data_attr: {},
    });

    expect(breakdown.minReserveStroops).toBe(60_000_000n);
    expect(breakdown.spendableStroops).toBe(0n);
  });
});

describe('AccountReserveCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.horizonUrl = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('shows an accessible alert for empty or invalid publicKey without calling Horizon', () => {
    render(<AccountReserveCard publicKey="" />);
    expect(screen.getByRole('alert').textContent).toContain('No Stellar public key');
    expect(state.callMock).not.toHaveBeenCalled();

    cleanup();
    render(<AccountReserveCard publicKey="INVALID_KEY" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key');
    expect(state.callMock).not.toHaveBeenCalled();
  });

  it('handles unfunded accounts (404) with an accessible alert', async () => {
    state.callMock.mockRejectedValueOnce({ response: { status: 404 } });
    render(<AccountReserveCard publicKey={validKey} network="testnet" />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('unfunded');
    expect(state.horizonUrl).toBe('https://horizon-testnet.stellar.org');
  });

  it('renders segmented visual bar with accessible summary and itemized subentry table', async () => {
    state.callMock.mockResolvedValueOnce({
      id: validKey,
      subentry_count: 3,
      num_sponsoring: 1,
      num_sponsored: 0,
      balances: [
        {
          asset_type: 'native',
          balance: '10.0000000',
          buying_liabilities: '0.0000000',
          selling_liabilities: '1.5000000',
        },
        {
          asset_type: 'credit_alphanum4',
          asset_code: 'USDC',
          asset_issuer: validIssuer,
          balance: '20.0000000',
        },
      ],
      signers: [
        { key: validKey, weight: 1, type: 'ed25519_public_key' },
        { key: extraSignerKey, weight: 1, type: 'ed25519_public_key' },
      ],
      data_attr: {},
    });

    render(<AccountReserveCard publicKey={validKey} network="mainnet" />);

    // (2 + 3 + 1 - 0) * 0.5 = 3 XLM reserved, 1.5 XLM liabilities, 5.5 XLM spendable
    const bar = await screen.findByRole('img', {
      name: /Total balance 10 XLM: 3 XLM reserved, 1.5 XLM in selling liabilities, 5.5 XLM spendable\./,
    });
    expect(bar).toBeTruthy();
    expect(state.horizonUrl).toBe('https://horizon.stellar.org');

    expect(screen.getByText('Base Account')).toBeTruthy();
    expect(screen.getByText('Trustlines')).toBeTruthy();
    expect(screen.getByText('Offers')).toBeTruthy();
    expect(screen.getByText('Signers')).toBeTruthy();
    expect(screen.getByText('Data')).toBeTruthy();
    expect(screen.getByText('Sponsoring')).toBeTruthy();
    expect(screen.getByText('Minimum Reserve')).toBeTruthy();
  });

  it('supports horizonUrl override and clears retries/late resolutions on unmount', async () => {
    vi.useFakeTimers();
    try {
      state.callMock
        .mockRejectedValueOnce({ response: { status: 429 } })
        .mockResolvedValueOnce({
          id: validKey,
          subentry_count: 0,
          num_sponsoring: 0,
          num_sponsored: 0,
          balances: [{ asset_type: 'native', balance: '5.0000000', selling_liabilities: '0' }],
          signers: [{ key: validKey, weight: 1, type: 'ed25519_public_key' }],
          data_attr: {},
        })
        .mockRejectedValueOnce({ status: 503 });

      const view = render(
        <AccountReserveCard
          publicKey={validKey}
          network="testnet"
          horizonUrl="https://custom-horizon.example"
        />,
      );

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });

      expect(state.callMock).toHaveBeenCalledTimes(2);
      expect(state.horizonUrl).toBe('https://custom-horizon.example');
      expect(screen.getByText('4 XLM')).toBeTruthy();

      view.rerender(
        <AccountReserveCard
          publicKey={validKey}
          network="mainnet"
          horizonUrl="https://other-horizon.example"
        />,
      );
      await act(async () => {});
      expect(vi.getTimerCount()).toBe(1);
      view.unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      state.callMock.mockReset();
      vi.useRealTimers();
    }
  });
});
