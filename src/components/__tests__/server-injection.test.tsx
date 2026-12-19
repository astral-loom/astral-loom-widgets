import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Keypair, StrKey, Horizon, rpc } from '@stellar/stellar-sdk';

// The SDK's server constructors are replaced with counters: when a client is
// injected, neither may run. When none is injected, they record the URL so
// the existing horizonUrl / rpcUrl / network fallback can be checked.
const state = vi.hoisted(() => ({
  horizonUrls: [] as string[],
  rpcUrls: [] as string[],
  defaultAccountCall: vi.fn(),
  defaultOperationsCall: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class CountingHorizonServer {
        constructor(url: string) {
          state.horizonUrls.push(url);
        }
        accounts() {
          return { accountId: () => ({ call: state.defaultAccountCall }) };
        }
        operations() {
          return {
            forAccount: () => ({
              order: () => ({ limit: () => ({ call: state.defaultOperationsCall }) }),
            }),
          };
        }
      },
    },
    rpc: {
      ...actual.rpc,
      Server: class CountingRpcServer {
        constructor(url: string) {
          state.rpcUrls.push(url);
        }
        simulateTransaction() {
          return Promise.resolve({ error: 'default server used' });
        }
      },
    },
  };
});

import { BalanceCard } from '../BalanceCard';
import { TransactionHistory } from '../TransactionHistory';
import { SorobanContractUI } from '../SorobanContractUI';

const account = Keypair.random().publicKey();
const other = Keypair.random().publicKey();
const contractId = StrKey.encodeContract(Buffer.alloc(32, 7));

function fakeHorizon(balances: unknown[]): {
  server: Horizon.Server;
  accountId: ReturnType<typeof vi.fn>;
} {
  const accountId = vi.fn(() => ({ call: () => Promise.resolve({ balances }) }));
  const server = { accounts: () => ({ accountId }) } as unknown as Horizon.Server;
  return { server, accountId };
}

function fakeOperations(pages: Array<{ records: unknown[] }>): Horizon.Server {
  const [first, ...rest] = pages;
  const withNext = (page: { records: unknown[] }, remaining: Array<{ records: unknown[] }>) => ({
    ...page,
    next: remaining.length
      ? () => Promise.resolve(withNext(remaining[0], remaining.slice(1)))
      : undefined,
  });
  return {
    operations: () => ({
      forAccount: () => ({
        order: () => ({ limit: () => ({ call: () => Promise.resolve(withNext(first, rest)) }) }),
      }),
    }),
  } as unknown as Horizon.Server;
}

function payment(id: string, amount: string) {
  return {
    id,
    created_at: '2026-01-01T00:00:00Z',
    type: 'payment',
    source_account: other,
    from: other,
    to: account,
    amount,
    asset_type: 'native',
  };
}

describe('injected Horizon and Soroban clients (#169)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.horizonUrls.length = 0;
    state.rpcUrls.length = 0;
  });

  afterEach(() => {
    cleanup();
  });

  it('BalanceCard uses the injected horizonServer and builds none of its own', async () => {
    const { server, accountId } = fakeHorizon([{ asset_type: 'native', balance: '1.0000000' }]);
    render(<BalanceCard publicKey={account} horizonServer={server} horizonUrl="https://x.test" />);

    expect(await screen.findByText('1.0000000')).toBeTruthy();
    expect(accountId).toHaveBeenCalledWith(account);
    expect(state.horizonUrls).toEqual([]);
  });

  it('never installs cancellation interceptors on an injected, app-owned client', async () => {
    // The widgets cancel their own clients through axios interceptors. A
    // shared client must not get one: it would cancel the host app's later
    // requests once this widget unmounts or refetches.
    const use = vi.fn();
    const httpClient = { CancelToken: class {}, interceptors: { request: { use } } };
    const balances = fakeHorizon([{ asset_type: 'native', balance: '1.0000000' }]);
    const shared = Object.assign(balances.server, { httpClient });
    const ops = Object.assign(fakeOperations([{ records: [payment('1', '1.0000000')] }]), {
      httpClient,
    });

    const { unmount } = render(<BalanceCard publicKey={account} horizonServer={shared} />);
    expect(await screen.findByText('1.0000000')).toBeTruthy();
    unmount();
    render(<TransactionHistory publicKey={account} horizonServer={ops} />);
    expect((await screen.findAllByTestId('tx-row')).length).toBe(1);

    expect(use).not.toHaveBeenCalled();
  });

  it('BalanceCard refetches through a newly injected server on prop update', async () => {
    const first = fakeHorizon([{ asset_type: 'native', balance: '1.0000000' }]);
    const second = fakeHorizon([{ asset_type: 'native', balance: '2.0000000' }]);
    const { rerender } = render(<BalanceCard publicKey={account} horizonServer={first.server} />);
    expect(await screen.findByText('1.0000000')).toBeTruthy();

    rerender(<BalanceCard publicKey={account} horizonServer={second.server} />);
    expect(await screen.findByText('2.0000000')).toBeTruthy();
    expect(first.accountId).toHaveBeenCalledTimes(1);
    expect(second.accountId).toHaveBeenCalledTimes(1);
    expect(state.horizonUrls).toEqual([]);
  });

  it('BalanceCard still falls back to horizonUrl, then the network preset', async () => {
    state.defaultAccountCall.mockResolvedValue({ balances: [] });
    const { rerender } = render(
      <BalanceCard publicKey={account} horizonUrl="https://proxy.example" />,
    );
    await waitFor(() => expect(state.horizonUrls).toEqual(['https://proxy.example']));

    rerender(<BalanceCard publicKey={account} network="mainnet" />);
    await waitFor(() =>
      expect(state.horizonUrls).toEqual(['https://proxy.example', 'https://horizon.stellar.org']),
    );
  });

  it('TransactionHistory pages through the injected horizonServer', async () => {
    const server = fakeOperations([
      { records: [payment('1', '1.0000000'), payment('2', '2.0000000')] },
      { records: [payment('3', '3.0000000')] },
    ]);
    render(<TransactionHistory publicKey={account} horizonServer={server} limit={2} />);

    expect((await screen.findAllByTestId('tx-row')).length).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    await waitFor(() => expect(screen.getAllByTestId('tx-row').length).toBe(3));
    expect(state.horizonUrls).toEqual([]);
  });

  it('TransactionHistory still falls back to horizonUrl when nothing is injected', async () => {
    state.defaultOperationsCall.mockResolvedValue({ records: [] });
    render(<TransactionHistory publicKey={account} horizonUrl="https://proxy.example" />);
    expect(await screen.findByText('No recent transactions found.')).toBeTruthy();
    expect(state.horizonUrls).toEqual(['https://proxy.example']);
  });

  it('SorobanContractUI simulates through the injected sorobanServer', async () => {
    const simulateTransaction = vi.fn(() => Promise.resolve({ error: 'from injected server' }));
    const server = { simulateTransaction } as unknown as rpc.Server;
    render(
      <SorobanContractUI contractId={contractId} sorobanServer={server} rpcUrl="https://x.test" />,
    );

    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'balance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('from injected server');
    expect(simulateTransaction).toHaveBeenCalledTimes(1);
    expect(state.rpcUrls).toEqual([]);
  });

  it('SorobanContractUI still falls back to rpcUrl when nothing is injected', async () => {
    render(<SorobanContractUI contractId={contractId} rpcUrl="https://rpc.proxy.example" />);
    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'balance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('default server used');
    expect(state.rpcUrls).toEqual(['https://rpc.proxy.example']);
  });
});

describe('exact amounts in data widgets (#167)', () => {
  afterEach(() => {
    cleanup();
  });

  it('BalanceCard shows int64-edge and sub-stroop-adjacent balances exactly', async () => {
    const issuer = Keypair.random().publicKey();
    const { server } = fakeHorizon([
      { asset_type: 'native', balance: '922337203685.4775807' },
      {
        asset_type: 'credit_alphanum4',
        asset_code: 'USDC',
        asset_issuer: issuer,
        balance: '0.0000001',
      },
      { asset_type: 'credit_alphanum4', asset_code: 'ZERO', asset_issuer: other, balance: '0' },
    ]);
    render(<BalanceCard publicKey={account} horizonServer={server} />);

    expect(await screen.findByText('922337203685.4775807')).toBeTruthy();
    expect(screen.getByText('0.0000001')).toBeTruthy();
    expect(screen.getByText('0.0000000')).toBeTruthy();
  });

  it('TransactionHistory shows a malformed amount as "-" rather than a wrong number', async () => {
    const server = fakeOperations([
      { records: [payment('1', '922337203685.4775807'), payment('2', '1e9')] },
    ]);
    render(<TransactionHistory publicKey={account} horizonServer={server} />);

    const rows = await screen.findAllByTestId('tx-row');
    expect(rows[0].textContent).toContain('+922337203685.4775807');
    expect(rows[1].textContent).toContain('+-');
    expect(rows[1].textContent).not.toContain('1e9');
  });

  it('TransactionHistory strips BiDi spoofing from an asset code', async () => {
    const record = {
      ...payment('1', '5.0000000'),
      asset_type: 'credit_alphanum4',
      asset_code: '\u202EUSDC',
    };
    const server = fakeOperations([{ records: [record] }]);
    render(<TransactionHistory publicKey={account} horizonServer={server} />);

    const [row] = await screen.findAllByTestId('tx-row');
    expect(row.textContent).toContain('USDC');
    expect(row.textContent).not.toContain('\u202E');
  });
});
