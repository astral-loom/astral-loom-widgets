import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

/** The card formats with the runtime locale, so derive expectations the same way. */
const usd = (n: number) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(n);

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

import { PortfolioSummaryCard } from '../PortfolioSummaryCard';

const validKey = Keypair.random().publicKey();
const validIssuer = Keypair.random().publicKey();

const balances = [
  { asset_type: 'native', balance: '100.0000000' },
  {
    asset_type: 'credit_alphanum4',
    asset_code: 'USDC',
    asset_issuer: validIssuer,
    balance: '50.0000000',
  },
  {
    asset_type: 'credit_alphanum12',
    asset_code: 'ZEROCOIN',
    asset_issuer: validIssuer,
    balance: '0.0000000',
  },
];

describe('PortfolioSummaryCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.horizonUrl = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('shows fiat total, allocation shares and rows sorted by value with a price provider', async () => {
    state.callMock.mockResolvedValueOnce({ balances });
    const priceProvider = vi.fn().mockResolvedValue({ XLM: 0.5, USDC: 1, ZEROCOIN: 2 });

    render(<PortfolioSummaryCard publicKey={validKey} priceProvider={priceProvider} />);

    // 100 XLM at 0.5 plus 50 USDC at 1 is 100 USD, split evenly.
    expect(await screen.findByText(usd(100))).toBeTruthy();
    expect(screen.getByText('Total portfolio value:')).toBeTruthy();
    expect(screen.getByText('XLM is 50.0% of the portfolio.')).toBeTruthy();
    expect(screen.getByText('USDC is 50.0% of the portfolio.')).toBeTruthy();
    expect(priceProvider).toHaveBeenCalledWith([
      { assetCode: 'XLM', balance: '100.0000000' },
      { assetCode: 'USDC', issuer: validIssuer, balance: '50.0000000' },
      { assetCode: 'ZEROCOIN', issuer: validIssuer, balance: '0.0000000' },
    ]);
    const items = screen.getByLabelText('Asset allocation').querySelectorAll('li');
    expect(items[0].textContent).toContain('XLM');
    expect(items[2].textContent).toContain('ZEROCOIN');
  });

  it('prefers an issuer-specific price and formats other currencies', async () => {
    state.callMock.mockResolvedValueOnce({ balances });
    const priceProvider = vi
      .fn()
      .mockResolvedValue({ XLM: 1, USDC: 9, [`USDC:${validIssuer}`]: 2 });

    render(
      <PortfolioSummaryCard publicKey={validKey} priceProvider={priceProvider} currency="EUR" />,
    );

    // 100 XLM at 1 plus 50 USDC at the issuer price 2 is 200 EUR.
    expect(await screen.findByText(/200[.,]00/)).toBeTruthy();
    expect(screen.getAllByText(/€|EUR/).length).toBeGreaterThan(0);
  });

  it('falls back to a plain label for an unknown currency code', async () => {
    state.callMock.mockResolvedValueOnce({ balances });
    const priceProvider = vi.fn().mockResolvedValue({ XLM: 1, USDC: 1 });

    render(
      <PortfolioSummaryCard publicKey={validKey} priceProvider={priceProvider} currency="ZZZ" />,
    );

    expect(await screen.findByText('ZZZ 150.00')).toBeTruthy();
  });

  it('works without a price provider, sorting rows by balance', async () => {
    state.callMock.mockResolvedValueOnce({ balances: [...balances].reverse() });

    render(<PortfolioSummaryCard publicKey={validKey} network="mainnet" />);

    expect(await screen.findByText('100.0000000')).toBeTruthy();
    expect(screen.queryByText(/Total portfolio value/)).toBeNull();
    const items = screen.getByLabelText('Asset allocation').querySelectorAll('li');
    expect(items[0].textContent).toContain('XLM');
    expect(items[1].textContent).toContain('USDC');
    expect(state.horizonUrl).toBe('https://horizon.stellar.org');
  });

  it('hides zero balances from the prop and from the toggle', async () => {
    state.callMock.mockResolvedValueOnce({ balances });

    render(<PortfolioSummaryCard publicKey={validKey} hideZeroBalances />);

    expect(await screen.findByText('XLM')).toBeTruthy();
    expect(screen.queryByText('ZEROCOIN')).toBeNull();

    fireEvent.click(screen.getByLabelText('Hide zero balances'));
    expect(screen.getByText('ZEROCOIN')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Hide zero balances'));
    expect(screen.queryByText('ZEROCOIN')).toBeNull();
  });

  it('notes unpriced assets and leaves them out of the total', async () => {
    state.callMock.mockResolvedValueOnce({ balances });
    const priceProvider = vi.fn().mockResolvedValue({ XLM: 1 });

    render(<PortfolioSummaryCard publicKey={validKey} priceProvider={priceProvider} />);

    expect(await screen.findByText(usd(100))).toBeTruthy();
    expect(screen.getByText(/not counted in the total/)).toBeTruthy();
    expect(screen.getByText('USDC')).toBeTruthy();
    expect(screen.queryByText(/USDC is/)).toBeNull();
  });

  it('shows balances only when the price provider fails', async () => {
    state.callMock.mockResolvedValueOnce({ balances });
    const priceProvider = vi.fn().mockRejectedValue(new Error('price feed down'));

    render(<PortfolioSummaryCard publicKey={validKey} priceProvider={priceProvider} />);

    expect(await screen.findByText(/Prices are unavailable/)).toBeTruthy();
    expect(screen.getByText(/price feed down/)).toBeTruthy();
    expect(screen.getByText('100.0000000')).toBeTruthy();
    expect(screen.queryByText(/Total portfolio value/)).toBeNull();
  });

  it('shows an accessible error for an empty or invalid key without calling Horizon', () => {
    render(<PortfolioSummaryCard publicKey="" />);
    expect(screen.getByRole('alert').textContent).toContain('No Stellar public key');
    expect(state.callMock).not.toHaveBeenCalled();

    cleanup();
    render(<PortfolioSummaryCard publicKey="INVALID_KEY" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key');
    expect(state.callMock).not.toHaveBeenCalled();
  });

  it('renders Horizon errors and ignores late price results after unmount', async () => {
    state.callMock.mockRejectedValueOnce(new Error('Horizon unavailable'));
    render(<PortfolioSummaryCard publicKey={validKey} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Horizon unavailable');

    cleanup();

    let resolvePrices!: (val: Record<string, number>) => void;
    state.callMock.mockResolvedValueOnce({ balances });
    const priceProvider = vi.fn().mockReturnValueOnce(
      new Promise<Record<string, number>>((resolve) => {
        resolvePrices = resolve;
      }),
    );
    const { unmount } = render(
      <PortfolioSummaryCard publicKey={validKey} priceProvider={priceProvider} />,
    );
    expect(await screen.findByText('100.0000000')).toBeTruthy();
    unmount();
    resolvePrices({ XLM: 1 });
    await Promise.resolve();
  });

  it('shows an empty state when the account has no balances', async () => {
    state.callMock.mockResolvedValueOnce({ balances: [] });

    render(<PortfolioSummaryCard publicKey={validKey} horizonUrl="https://horizon.example" />);

    expect(await screen.findByText('No balances found.')).toBeTruthy();
    expect(state.horizonUrl).toBe('https://horizon.example');
  });
});
