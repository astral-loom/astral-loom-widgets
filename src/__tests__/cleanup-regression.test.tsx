/// <reference types="vite/client" />
/**
 * Timer and resource-cleanup regression suite.
 *
 * Every exported widget is mounted, driven into an async interaction (copy,
 * load more, simulate, image fallback), unmounted part way through, and then
 * checked for leaked timers with Vitest's fake-timer counter. A widget that
 * schedules `setTimeout`/`setInterval` work without clearing it on unmount, or
 * that keeps updating state after unmount, fails here.
 *
 * Every widget exported from `src/index.ts` needs at least one scenario; the
 * coverage test at the bottom enforces that. Add scenarios to `scenarios`
 * below, or keep them next to the widget's own tests in a `*.cleanup.tsx`
 * file inside any `__tests__` folder under `src`. Its default export takes
 * the `CleanupHarness` and returns `{ WidgetName: Scenario[] }`. Those files
 * are picked up automatically, so a new widget does not have to edit this
 * file.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { Keypair, StrKey, nativeToScVal } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  accountCall: vi.fn(),
  operationsCall: vi.fn(),
  simulate: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        accounts() {
          return { accountId: () => ({ call: state.accountCall }) };
        }
        operations() {
          return {
            forAccount: () => ({
              order: () => ({
                limit: () => ({ call: state.operationsCall }),
              }),
            }),
          };
        }
      },
    },
    rpc: {
      ...actual.rpc,
      Server: class MockRpcServer {
        simulateTransaction(tx: unknown) {
          return state.simulate(tx);
        }
      },
    },
  };
});

import * as widgets from '../index';
import {
  AccountAvatar,
  AssetBadge,
  BalanceCard,
  LoomThemeProvider,
  OfflineNotice,
  QRPaymentRequest,
  SacTokenCard,
  SorobanContractUI,
  StellarErrorAlert,
  StellarPassphraseBadge,
  TransactionHistory,
} from '../index';

const accountKey = Keypair.random().publicKey();
const counterpartyKey = Keypair.random().publicKey();
const contractId = StrKey.encodeContract(Buffer.alloc(32, 7));

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Let pending promise callbacks (mocked Horizon/RPC/clipboard) run inside act(). */
async function flushAsync(): Promise<void> {
  await act(async () => {});
}

function expectNoPendingTimers(): void {
  expect(vi.getTimerCount()).toBe(0);
}

function payment(id: string) {
  return {
    id,
    created_at: '2026-12-01T10:00:00Z',
    type: 'payment',
    source_account: counterpartyKey,
    from: counterpartyKey,
    to: accountKey,
    amount: '1.0000000',
    asset_type: 'native',
  };
}

function mockClipboard(writeText: () => Promise<void>): void {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(writeText) },
    configurable: true,
  });
}

interface Scenario {
  name: string;
  run: () => Promise<void>;
}

/** Mocks and helpers handed to `*.cleanup.tsx` scenario files. */
export interface CleanupHarness {
  /** Mocked Horizon `accounts().accountId().call` and `operations()...call`, and RPC `simulateTransaction`. */
  state: typeof state;
  accountKey: string;
  counterpartyKey: string;
  deferred: typeof deferred;
  flushAsync: typeof flushAsync;
  expectNoPendingTimers: typeof expectNoPendingTimers;
  mockClipboard: typeof mockClipboard;
  payment: typeof payment;
}

type ScenarioFactory = (harness: CleanupHarness) => Record<string, Scenario[]>;

const harness: CleanupHarness = {
  state,
  accountKey,
  counterpartyKey,
  deferred,
  flushAsync,
  expectNoPendingTimers,
  mockClipboard,
  payment,
};

const scenarios: Record<string, Scenario[]> = {
  BalanceCard: [
    {
      name: 'clears the "Copied!" reset timer when unmounted right after copying',
      run: async () => {
        mockClipboard(() => Promise.resolve());
        state.accountCall.mockResolvedValue({ balances: [] });

        const { unmount } = render(<BalanceCard publicKey={accountKey} />);
        await flushAsync();

        fireEvent.click(screen.getByRole('button', { name: 'Copy public key' }));
        await flushAsync();
        expect(screen.getByText('Copied!')).toBeTruthy();
        expect(vi.getTimerCount()).toBe(1);

        unmount();
        expectNoPendingTimers();
      },
    },
    {
      name: 'starts no reset timer when unmounted while the clipboard write is pending',
      run: async () => {
        const write = deferred<void>();
        mockClipboard(() => write.promise);
        state.accountCall.mockResolvedValue({ balances: [] });

        const { unmount } = render(<BalanceCard publicKey={accountKey} />);
        await flushAsync();

        fireEvent.click(screen.getByRole('button', { name: 'Copy public key' }));
        unmount();
        write.resolve();
        await flushAsync();

        expectNoPendingTimers();
      },
    },
    {
      name: 'keeps one reset timer across repeated copies and clears it when it fires',
      run: async () => {
        mockClipboard(() => Promise.resolve());
        state.accountCall.mockResolvedValue({ balances: [] });

        const { unmount } = render(<BalanceCard publicKey={accountKey} />);
        await flushAsync();

        const copyButton = screen.getByRole('button', { name: 'Copy public key' });
        fireEvent.click(copyButton);
        await flushAsync();
        fireEvent.click(copyButton);
        await flushAsync();
        expect(vi.getTimerCount()).toBe(1);

        await act(async () => {
          await vi.runOnlyPendingTimersAsync();
        });
        expect(screen.getByText('Copy')).toBeTruthy();
        expectNoPendingTimers();

        unmount();
        expectNoPendingTimers();
      },
    },
    {
      name: 'leaves nothing behind when unmounted while balances are loading',
      run: async () => {
        const account = deferred<{ balances: unknown[] }>();
        state.accountCall.mockReturnValue(account.promise);

        const { unmount } = render(<BalanceCard publicKey={accountKey} />);
        expect(screen.getByText('Loading balances...')).toBeTruthy();

        unmount();
        account.resolve({ balances: [{ asset_type: 'native', balance: '1.0000000' }] });
        await flushAsync();

        expectNoPendingTimers();
      },
    },
  ],

  TransactionHistory: [
    {
      name: 'leaves nothing behind when unmounted while history is loading',
      run: async () => {
        const page = deferred<{ records: unknown[] }>();
        state.operationsCall.mockReturnValue(page.promise);

        const { unmount } = render(<TransactionHistory publicKey={accountKey} />);
        expect(screen.getByRole('status')).toBeTruthy();

        unmount();
        page.resolve({ records: [payment('late-1')] });
        await flushAsync();

        expectNoPendingTimers();
      },
    },
    {
      name: 'leaves nothing behind when unmounted while Load More is pending',
      run: async () => {
        const nextPage = deferred<{ records: unknown[] }>();
        state.operationsCall.mockResolvedValue({
          records: [payment('1'), payment('2')],
          next: () => nextPage.promise,
        });

        const { unmount } = render(<TransactionHistory publicKey={accountKey} limit={2} />);
        await flushAsync();

        fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
        expect(screen.getByRole('button', { name: 'Loading...' })).toBeTruthy();

        unmount();
        nextPage.resolve({ records: [payment('3')] });
        await flushAsync();

        expectNoPendingTimers();
      },
    },
  ],

  SorobanContractUI: [
    {
      name: 'leaves nothing behind when unmounted mid-simulation',
      run: async () => {
        const simulation = deferred<unknown>();
        state.simulate.mockReturnValue(simulation.promise);

        const { unmount } = render(<SorobanContractUI contractId={contractId} />);
        fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'balance' } });
        fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));
        await flushAsync();
        expect(screen.getByRole('button', { name: 'Simulating...' })).toBeTruthy();
        expect(state.simulate).toHaveBeenCalledTimes(1);

        unmount();
        simulation.resolve({
          id: '1',
          latestLedger: 1,
          minResourceFee: '100',
          transactionData: {},
          result: { retval: nativeToScVal(1, { type: 'u32' }), auth: [] },
        });
        await flushAsync();

        expectNoPendingTimers();
      },
    },
  ],

  SacTokenCard: [
    {
      name: 'does not update state after unmounting during a read simulation',
      run: async () => {
        const simulation = deferred<unknown>();
        state.simulate.mockReturnValue(simulation.promise);

        const { unmount } = render(<SacTokenCard contractId={contractId} />);
        await flushAsync();
        expect(state.simulate).toHaveBeenCalledTimes(1);

        unmount();
        simulation.resolve({
          id: '1',
          latestLedger: 1,
          minResourceFee: '100',
          transactionData: {},
          result: { retval: nativeToScVal('Test Token', { type: 'string' }), auth: [] },
        });
        await flushAsync();

        expectNoPendingTimers();
      },
    },
  ],

  QRPaymentRequest: [
    {
      name: 'mounts and unmounts a SEP-0007 request without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <QRPaymentRequest destination={accountKey} amount="5" memo="invoice" />,
        );
        expect(screen.getByText('Destination')).toBeTruthy();

        unmount();
        expectNoPendingTimers();
      },
    },
  ],

  AssetBadge: [
    {
      name: 'falls back from a broken icon and unmounts without scheduling timers',
      run: async () => {
        const { unmount, container } = render(
          <AssetBadge
            assetCode="AQUA"
            issuer={counterpartyKey}
            iconUrl="https://icon.invalid/a.png"
          />,
        );
        fireEvent.error(screen.getByRole('img', { name: 'AQUA' }));
        expect(container.querySelector('.loom-asset-icon-fallback')).toBeTruthy();

        unmount();
        expectNoPendingTimers();
      },
    },
  ],
  AccountAvatar: [
    {
      name: 'renders and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<AccountAvatar address={accountKey} />);
        expect(
          screen.getByRole('img', { name: `Stellar account avatar for ${accountKey}` }),
        ).toBeTruthy();

        unmount();
        expectNoPendingTimers();
      },
    },
  ],

  StellarErrorAlert: [
    {
      name: 'mounts and unmounts with retry and dismiss actions without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <StellarErrorAlert
            error={new Error('boom')}
            onRetry={() => undefined}
            onDismiss={() => undefined}
          />,
        );
        expect(screen.getByRole('alert')).toBeTruthy();

        unmount();
        expectNoPendingTimers();
      },
    },
  ],

  StellarPassphraseBadge: [
    {
      name: 'clears the copy reset timer when unmounted right after copying',
      run: async () => {
        mockClipboard(() => Promise.resolve());

        const { unmount } = render(<StellarPassphraseBadge network="testnet" />);
        fireEvent.click(screen.getByRole('button', { name: 'Details' }));
        fireEvent.click(screen.getByRole('button', { name: 'Copy passphrase' }));
        await flushAsync();
        expect(screen.getByText('Copied!')).toBeTruthy();
        expect(vi.getTimerCount()).toBe(1);

        unmount();
        expectNoPendingTimers();
      },
    },
  ],

  LoomThemeProvider: [
    {
      name: 'removes its matchMedia listener and leaves no timers on unmount in system mode',
      run: async () => {
        const removeEventListener = vi.fn();
        const originalMatchMedia = window.matchMedia;
        window.matchMedia = vi.fn().mockReturnValue({
          matches: false,
          media: '(prefers-color-scheme: dark)',
          addEventListener: vi.fn(),
          removeEventListener,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as typeof window.matchMedia;
        try {
          const { unmount } = render(
            <LoomThemeProvider theme="system">
              <span>child</span>
            </LoomThemeProvider>,
          );
          await flushAsync();
          unmount();
          expect(removeEventListener).toHaveBeenCalled();
          expectNoPendingTimers();
        } finally {
          window.matchMedia = originalMatchMedia;
        }
      },
    },
  ],

  OfflineNotice: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<OfflineNotice />);
        expect(screen.getByRole('status')).toBeTruthy();

        unmount();
        expectNoPendingTimers();
      },
    },
  ],
};

const scenarioFiles = import.meta.glob<{ default: ScenarioFactory }>(
  '../**/__tests__/*.cleanup.tsx',
  {
    eager: true,
  },
);
for (const [file, module] of Object.entries(scenarioFiles)) {
  for (const [widget, widgetScenarios] of Object.entries(module.default(harness))) {
    if (scenarios[widget]) {
      throw new Error(`${file} redefines cleanup scenarios for ${widget}`);
    }
    scenarios[widget] = widgetScenarios;
  }
}

describe('timer and resource cleanup on unmount', () => {
  let consoleError: MockInstance<typeof console.error>;
  let consoleWarn: MockInstance<typeof console.warn>;

  beforeEach(() => {
    vi.useFakeTimers();
    state.accountCall.mockReset();
    state.operationsCall.mockReset();
    state.simulate.mockReset();
    consoleError = vi.spyOn(console, 'error');
    consoleWarn = vi.spyOn(console, 'warn');
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    consoleError.mockRestore();
    consoleWarn.mockRestore();
  });

  for (const [widget, widgetScenarios] of Object.entries(scenarios)) {
    describe(widget, () => {
      for (const scenario of widgetScenarios) {
        it(scenario.name, async () => {
          await scenario.run();
          expect(consoleError).not.toHaveBeenCalled();
          expect(consoleWarn).not.toHaveBeenCalled();
        });
      }
    });
  }

  it('has a cleanup scenario for every widget exported from src/index.ts', () => {
    const exportedWidgets = Object.entries(widgets)
      .filter(([name, value]) => typeof value === 'function' && /^[A-Z]/.test(name))
      .map(([name]) => name)
      .sort();

    expect(Object.keys(scenarios).sort()).toEqual(exportedWidgets);
  });
});
