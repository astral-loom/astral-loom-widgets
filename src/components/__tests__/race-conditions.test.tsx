/**
 * Async race-condition stress tests (#171).
 *
 * Every Horizon / Soroban RPC request returns a manually resolved deferred
 * promise, so each test controls exactly when, and in which order, responses
 * arrive. The invariant under test: a response for an older prop selection
 * never reaches the screen once a newer selection has been made.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair, StrKey, nativeToScVal } from '@stellar/stellar-sdk';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type RequestKind = 'account' | 'operations' | 'next-page' | 'simulate';

interface PendingRequest {
  kind: RequestKind;
  /** Horizon / RPC base URL the widget used for this request. */
  url: string;
  /** Account, or `method@contractId` for simulations. */
  target: string;
  deferred: Deferred<unknown>;
}

const state = vi.hoisted(() => ({
  requests: [] as PendingRequest[],
  track: null as unknown as (kind: RequestKind, url: string, target: string) => Promise<unknown>,
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        constructor(readonly url: string) {}
        accounts() {
          return {
            accountId: (id: string) => ({ call: () => state.track('account', this.url, id) }),
          };
        }
        operations() {
          return {
            forAccount: (id: string) => ({
              order: () => ({
                limit: () => ({ call: () => state.track('operations', this.url, id) }),
              }),
            }),
          };
        }
      },
    },
    rpc: {
      ...actual.rpc,
      Server: class MockRpcServer {
        constructor(readonly url: string) {}
        simulateTransaction(tx: InstanceType<typeof actual.Transaction>) {
          // Identify the invocation so tests can tell submissions apart.
          const op = tx.operations[0] as {
            func?: { invokeContract?: { contractAddress: unknown; functionName: unknown } };
          };
          const invoke = op.func?.invokeContract;
          const contract = invoke
            ? actual.Address.fromScAddress(
                invoke.contractAddress as Parameters<typeof actual.Address.fromScAddress>[0],
              ).toString()
            : '?';
          const method = invoke
            ? new TextDecoder().decode((invoke.functionName as { bytes: Uint8Array }).bytes)
            : '?';
          return state.track('simulate', this.url, `${method}@${contract}`);
        }
      },
    },
  };
});

import { BalanceCard } from '../BalanceCard';
import { TransactionHistory } from '../TransactionHistory';
import { SorobanContractUI } from '../SorobanContractUI';

const keyA = Keypair.random().publicKey();
const keyB = Keypair.random().publicKey();
const keyC = Keypair.random().publicKey();
const contractA = StrKey.encodeContract(Buffer.alloc(32, 1));
const contractB = StrKey.encodeContract(Buffer.alloc(32, 2));

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  state.requests = [];
  state.track = (kind, url, target) => {
    const d = deferred<unknown>();
    state.requests.push({ kind, url, target, deferred: d });
    return d.promise;
  };
  consoleError = vi.spyOn(console, 'error');
});

afterEach(() => {
  cleanup();
  // Zero act(...) warnings (and no other React errors) in every stress test.
  expect(consoleError).not.toHaveBeenCalled();
  consoleError.mockRestore();
});

/** Flushes microtasks so resolved responses are applied inside act. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

function pending(kind: RequestKind): PendingRequest[] {
  return state.requests.filter((r) => r.kind === kind);
}

async function respond(request: PendingRequest | undefined, value: unknown): Promise<void> {
  expect(request).toBeDefined();
  request?.deferred.resolve(value);
  await settle();
}

/** Deterministic pseudo-random shuffle so stress runs are reproducible. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

// ── Fixtures ────────────────────────────────────────────────────────────────

/** Account response whose native balance identifies which request it answers. */
function account(balance: string) {
  return { balances: [{ asset_type: 'native', balance }] };
}

function payment(id: string, amount: string, to: string) {
  return {
    id,
    type: 'payment',
    created_at: '2026-12-01T10:00:00Z',
    source_account: keyC,
    from: keyC,
    to,
    amount,
    asset_type: 'native',
  };
}

/** One page of operations; `next` resolves through a tracked deferred. */
function page(
  owner: string,
  ids: string[],
  url: string,
  withNext = true,
): { records: ReturnType<typeof payment>[]; next?: () => Promise<unknown> } {
  return {
    records: ids.map((id) => payment(id, `${id}.0000000`, owner)),
    ...(withNext ? { next: () => state.track('next-page', url, owner) } : {}),
  };
}

function simSuccess(value: number) {
  return {
    id: String(value),
    latestLedger: 1,
    minResourceFee: '100',
    transactionData: {},
    result: { retval: nativeToScVal(value, { type: 'u32' }), auth: [] },
  };
}

function shownBalance(): string | null {
  return document.querySelector('.loom-balance-amount')?.textContent ?? null;
}

function shownRows(): string[] {
  return screen.queryAllByTestId('tx-row').map((row) => row.lastElementChild?.textContent ?? '');
}

function shownSimulation(): string | null {
  return document.querySelector('.result-box')?.textContent ?? null;
}

// ── BalanceCard ─────────────────────────────────────────────────────────────

describe('BalanceCard race conditions', () => {
  it('keeps the newest selection through A -> B -> A when responses arrive out of order', async () => {
    const view = render(<BalanceCard publicKey={keyA} />);
    view.rerender(<BalanceCard publicKey={keyB} />);
    view.rerender(<BalanceCard publicKey={keyA} />);
    const [a1, b, a2] = pending('account');
    expect([a1?.target, b?.target, a2?.target]).toEqual([keyA, keyB, keyA]);

    await respond(b, account('22.0000000'));
    expect(shownBalance()).toBeNull();
    await respond(a1, account('11.0000000'));
    expect(shownBalance()).toBeNull();
    await respond(a2, account('33.0000000'));
    expect(shownBalance()).toBe('33.0000000');
  });

  it('ignores a slow response from the previous network', async () => {
    const view = render(<BalanceCard publicKey={keyA} network="testnet" />);
    view.rerender(<BalanceCard publicKey={keyA} network="mainnet" />);
    const [testnet, mainnet] = pending('account');
    expect(testnet?.url).toContain('horizon-testnet');
    expect(mainnet?.url).toBe('https://horizon.stellar.org');

    await respond(mainnet, account('2.0000000'));
    await respond(testnet, account('1.0000000'));
    expect(shownBalance()).toBe('2.0000000');
  });

  it('ignores a slow response from the previous horizonUrl', async () => {
    const view = render(<BalanceCard publicKey={keyA} horizonUrl="https://one.example" />);
    view.rerender(<BalanceCard publicKey={keyA} horizonUrl="https://two.example" />);
    const [one, two] = pending('account');

    await respond(two, account('2.0000000'));
    await respond(one, account('1.0000000'));
    expect(shownBalance()).toBe('2.0000000');
  });

  it('never replaces the invalid-key error with a late response', async () => {
    const view = render(<BalanceCard publicKey={keyA} />);
    view.rerender(<BalanceCard publicKey="NOT_A_KEY" />);
    await respond(pending('account')[0], account('1.0000000'));
    expect(shownBalance()).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key');
  });

  it('never shows a late failure for an old selection', async () => {
    const view = render(<BalanceCard publicKey={keyA} />);
    view.rerender(<BalanceCard publicKey={keyB} />);
    const [a, b] = pending('account');
    await respond(b, account('2.0000000'));
    a?.deferred.reject(new Error('stale failure'));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(shownBalance()).toBe('2.0000000');
  });

  it('stress: 24 rapid switches resolved in shuffled order end on the last selection', async () => {
    const keys = [keyA, keyB, keyC];
    const networks = ['testnet', 'mainnet', 'futurenet'] as const;
    const view = render(<BalanceCard publicKey={keyA} />);
    for (let i = 1; i < 24; i++) {
      view.rerender(
        <BalanceCard publicKey={keys[i % 3] as string} network={networks[(i * 7) % 3]} />,
      );
    }
    const requests = pending('account');
    expect(requests).toHaveLength(24);
    const last = requests[requests.length - 1];
    for (const request of shuffled(requests.slice(0, -1), 42)) {
      await respond(request, account(`${state.requests.indexOf(request)}.0000000`));
      expect(shownBalance()).toBeNull();
    }
    await respond(last, account('final'));
    expect(shownBalance()).toBe('final');
  });
});

// ── TransactionHistory ──────────────────────────────────────────────────────

describe('TransactionHistory race conditions', () => {
  it('keeps the newest publicKey when the old first page resolves last', async () => {
    const view = render(<TransactionHistory publicKey={keyA} limit={2} />);
    view.rerender(<TransactionHistory publicKey={keyB} limit={2} />);
    const [a, b] = pending('operations');

    await respond(b, page(keyB, ['b1', 'b2'], b?.url ?? ''));
    await respond(a, page(keyA, ['a1', 'a2'], a?.url ?? ''));
    expect(shownRows()).toEqual(['+b1.0000000', '+b2.0000000']);
  });

  it.each([
    ['network', { network: 'mainnet' as const }],
    ['horizonUrl', { horizonUrl: 'https://two.example' }],
  ])('ignores a slow first page after a %s change', async (_name, change) => {
    const view = render(<TransactionHistory publicKey={keyA} limit={2} />);
    view.rerender(<TransactionHistory publicKey={keyA} limit={2} {...change} />);
    const [oldReq, newReq] = pending('operations');
    expect(oldReq?.url).not.toBe(newReq?.url);

    await respond(newReq, page(keyA, ['new1', 'new2'], newReq?.url ?? ''));
    await respond(oldReq, page(keyA, ['old1', 'old2'], oldReq?.url ?? ''));
    expect(shownRows()).toEqual(['+new1.0000000', '+new2.0000000']);
  });

  it.each([
    ['publicKey', { publicKey: keyB }],
    ['network', { network: 'futurenet' as const }],
  ])('discards an in-flight Load More when %s changes mid-fetch', async (_name, change) => {
    const view = render(<TransactionHistory publicKey={keyA} limit={2} />);
    const first = pending('operations')[0];
    await respond(first, page(keyA, ['a1', 'a2'], first?.url ?? ''));

    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    expect(screen.getByRole('button', { name: 'Loading...' })).toBeTruthy();
    const loadMore = pending('next-page')[0];

    view.rerender(<TransactionHistory publicKey={keyA} limit={2} {...change} />);
    const fresh = pending('operations')[1];
    const owner = change.publicKey ?? keyA;
    // The new selection's first page lands before the stale Load More page.
    await respond(fresh, page(owner, ['n1', 'n2'], fresh?.url ?? ''));
    await respond(loadMore, page(keyA, ['stale1', 'stale2'], loadMore?.url ?? '', false));

    expect(shownRows()).toEqual(['+n1.0000000', '+n2.0000000']);
    // Load More is usable again for the new selection, not stuck on "Loading...".
    const button = screen.getByRole('button', { name: 'Load More' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it('discards a stale Load More page that resolves before the new first page', async () => {
    const view = render(<TransactionHistory publicKey={keyA} limit={2} />);
    const first = pending('operations')[0];
    await respond(first, page(keyA, ['a1', 'a2'], first?.url ?? ''));
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    const loadMore = pending('next-page')[0];

    view.rerender(<TransactionHistory publicKey={keyB} limit={2} />);
    await respond(loadMore, page(keyA, ['stale1', 'stale2'], '', false));
    expect(shownRows()).toEqual([]);
    expect(screen.getByRole('status').textContent).toContain('Loading transaction history');

    const fresh = pending('operations')[1];
    await respond(fresh, page(keyB, ['b1'], fresh?.url ?? '', false));
    expect(shownRows()).toEqual(['+b1.0000000']);
  });

  it('switching back to the same account (A -> B -> A) does not resurrect the old Load More', async () => {
    const view = render(<TransactionHistory publicKey={keyA} limit={2} />);
    const first = pending('operations')[0];
    await respond(first, page(keyA, ['a1', 'a2'], first?.url ?? ''));
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    const loadMore = pending('next-page')[0];

    view.rerender(<TransactionHistory publicKey={keyB} limit={2} />);
    view.rerender(<TransactionHistory publicKey={keyA} limit={2} />);
    const again = pending('operations')[2];
    expect(again?.target).toBe(keyA);
    await respond(again, page(keyA, ['a1', 'a2'], again?.url ?? ''));
    await respond(loadMore, page(keyA, ['old3', 'old4'], '', false));
    await respond(pending('operations')[1], page(keyB, ['b1', 'b2'], ''));

    expect(shownRows()).toEqual(['+a1.0000000', '+a2.0000000']);
  });

  it('stress: rapid account and network switches in shuffled order end on the last selection', async () => {
    const keys = [keyA, keyB, keyC];
    const networks = ['testnet', 'mainnet', 'futurenet'] as const;
    const view = render(<TransactionHistory publicKey={keyA} limit={1} />);
    for (let i = 1; i < 18; i++) {
      view.rerender(
        <TransactionHistory
          publicKey={keys[i % 3] as string}
          network={networks[(i * 5) % 3]}
          limit={1}
        />,
      );
    }
    const requests = pending('operations');
    expect(requests).toHaveLength(18);
    const last = requests[requests.length - 1];
    for (const request of shuffled(requests.slice(0, -1), 7)) {
      await respond(request, page(request.target, [`stale${state.requests.indexOf(request)}`], ''));
      expect(shownRows()).toEqual([]);
    }
    await respond(last, page(last?.target ?? '', ['final'], '', false));
    expect(shownRows()).toEqual(['+final.0000000']);
  });
});

// ── SorobanContractUI ───────────────────────────────────────────────────────

describe('SorobanContractUI race conditions', () => {
  function simulate(methodName: string): void {
    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: methodName } });
    fireEvent.submit(screen.getByLabelText('Method Name').closest('form') as HTMLFormElement);
  }

  it.each([
    ['contractId', { contractId: contractB }],
    ['network', { contractId: contractA, network: 'mainnet' as const }],
    ['rpcUrl', { contractId: contractA, rpcUrl: 'https://rpc-two.example' }],
  ])('discards an in-flight simulation when %s changes', async (_name, next) => {
    const view = render(<SorobanContractUI contractId={contractA} />);
    simulate('balance');
    const inFlight = pending('simulate')[0];
    expect(inFlight?.target).toBe(`balance@${contractA}`);

    view.rerender(<SorobanContractUI {...next} />);
    expect(
      (screen.getByRole('button', { name: 'Simulate Invocation' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    await respond(inFlight, simSuccess(1));
    expect(shownSimulation()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    // The new selection still works.
    simulate('balance');
    const fresh = pending('simulate')[1];
    await respond(fresh, simSuccess(2));
    expect(shownSimulation()).toContain('2');
  });

  it('rapid re-submission shows only the latest result, even if the first resolves last', async () => {
    render(<SorobanContractUI contractId={contractA} />);
    simulate('first');
    simulate('second');
    const [first, second] = pending('simulate');
    expect(first?.target).toBe(`first@${contractA}`);
    expect(second?.target).toBe(`second@${contractA}`);

    await respond(second, simSuccess(222));
    expect(shownSimulation()).toContain('222');
    await respond(first, simSuccess(111));
    expect(shownSimulation()).toContain('222');
    expect(shownSimulation()).not.toContain('111');
  });

  it('a late failure from a superseded submission never replaces the newer result', async () => {
    render(<SorobanContractUI contractId={contractA} />);
    simulate('first');
    simulate('second');
    const [first, second] = pending('simulate');
    await respond(second, simSuccess(7));
    first?.deferred.reject(new Error('stale RPC failure'));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(shownSimulation()).toContain('7');
  });

  it('switching A -> B -> A mid-simulation never shows the first simulation', async () => {
    const view = render(<SorobanContractUI contractId={contractA} />);
    simulate('balance');
    view.rerender(<SorobanContractUI contractId={contractB} />);
    view.rerender(<SorobanContractUI contractId={contractA} />);
    await respond(pending('simulate')[0], simSuccess(9));
    expect(shownSimulation()).toBeNull();
    expect(
      (screen.getByRole('button', { name: 'Simulate Invocation' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});

// ── Unmount mid-request ─────────────────────────────────────────────────────

describe('unmounting with requests in flight', () => {
  it('applies no late responses after any widget unmounts', async () => {
    const balance = render(<BalanceCard publicKey={keyA} />);
    const history = render(<TransactionHistory publicKey={keyA} limit={2} />);
    const contract = render(<SorobanContractUI contractId={contractA} />);
    fireEvent.change(contract.getByLabelText('Method Name'), { target: { value: 'balance' } });
    fireEvent.submit(contract.getByLabelText('Method Name').closest('form') as HTMLFormElement);
    expect(state.requests.map((r) => r.kind).sort()).toEqual(['account', 'operations', 'simulate']);

    balance.unmount();
    history.unmount();
    contract.unmount();
    for (const request of state.requests) {
      request.deferred.resolve(
        request.kind === 'account'
          ? account('1.0000000')
          : request.kind === 'simulate'
            ? simSuccess(1)
            : page(keyA, ['late'], ''),
      );
    }
    await settle();
    // afterEach asserts that React logged no state-update or act() warnings.
  });
});
