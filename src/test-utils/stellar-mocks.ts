import { afterEach, beforeEach, expect, vi } from 'vitest';
import { Keypair, StrKey } from '@stellar/stellar-sdk';

type Sdk = typeof import('@stellar/stellar-sdk');

/* ------------------------------------------------------------------ */
/* Deterministic StrKeys                                               */
/* ------------------------------------------------------------------ */

export type StellarNetworkName = 'testnet' | 'mainnet';

/** Deterministic, valid `G...` account address derived from a seed byte. */
export function makeAccountId(seed: number): string {
  return Keypair.fromRawEd25519Seed(Buffer.alloc(32, seed)).publicKey();
}

/** Deterministic, valid `C...` contract address derived from a fill byte. */
export function makeContractId(seed: number): string {
  return StrKey.encodeContract(Buffer.alloc(32, seed));
}

/**
 * Valid StrKeys per network. Testnet and Mainnet share the same encoding, but
 * distinct values per network keep multi-network tests readable.
 */
export const STELLAR_KEYS: Record<
  StellarNetworkName,
  { account: string; issuer: string; counterparty: string; contract: string }
> = {
  testnet: {
    account: makeAccountId(1),
    issuer: makeAccountId(2),
    counterparty: makeAccountId(3),
    contract: makeContractId(4),
  },
  mainnet: {
    account: makeAccountId(11),
    issuer: makeAccountId(12),
    counterparty: makeAccountId(13),
    contract: makeContractId(14),
  },
};

/* ------------------------------------------------------------------ */
/* Horizon.Server mock                                                 */
/* ------------------------------------------------------------------ */

export function createHorizonMock() {
  const mock = {
    /** URL passed to the most recently constructed `Horizon.Server`. */
    lastUrl: '',
    /** `server.accounts().accountId(id).call()` */
    accountCall: vi.fn(),
    /** `server.operations().forAccount(id).order().limit().call()` */
    operationsCall: vi.fn(),
    /** `server.feeStats()` */
    feeStats: vi.fn(),
    /** `server.orderbook(selling, buying).call()` */
    orderbookCall: vi.fn(),
    Server: undefined as unknown as new (url: string) => object,
    reset() {
      mock.lastUrl = '';
      mock.accountCall.mockReset();
      mock.operationsCall.mockReset();
      mock.feeStats.mockReset();
      mock.orderbookCall.mockReset();
    },
  };
  mock.Server = class MockHorizonServer {
    constructor(url: string) {
      mock.lastUrl = url;
    }
    accounts() {
      return { accountId: () => ({ call: mock.accountCall }) };
    }
    operations() {
      const chain = {
        order: () => chain,
        limit: () => chain,
        cursor: () => chain,
        call: mock.operationsCall,
      };
      return { forAccount: () => chain };
    }
    feeStats() {
      return mock.feeStats();
    }
    orderbook() {
      return { call: mock.orderbookCall };
    }
  };
  return mock;
}
export type HorizonMock = ReturnType<typeof createHorizonMock>;

/** Account response with a native balance and optional extra balances. */
export function accountResponse(
  native = '10.0000000',
  extra: Array<Record<string, unknown>> = [],
): { balances: Array<Record<string, unknown>> } {
  return { balances: [{ asset_type: 'native', balance: native }, ...extra] };
}

/** A single payment operation record. */
export function paymentRecord(
  overrides: Partial<{
    id: string;
    from: string;
    to: string;
    amount: string;
    created_at: string;
  }> = {},
): Record<string, unknown> {
  return {
    id: '1',
    type: 'payment',
    from: STELLAR_KEYS.testnet.counterparty,
    to: STELLAR_KEYS.testnet.account,
    amount: '1.0000000',
    asset_type: 'native',
    created_at: '2026-10-01T10:00:00Z',
    ...overrides,
  };
}

/** Paginated operations page; `next` resolves to the following page. */
export function operationsPage(
  records: Array<Record<string, unknown>>,
  next?: () => Promise<unknown>,
) {
  return next ? { records, next } : { records };
}

export function feeStatsResponse() {
  return {
    last_ledger: '1000',
    last_ledger_base_fee: '100',
    ledger_capacity_usage: '0.5',
    fee_charged: { min: '100', mode: '100', p50: '100', p99: '500', max: '1000' },
    max_fee: { min: '100', mode: '100', p50: '100', p99: '500', max: '1000' },
  };
}

export function orderbookResponse() {
  return {
    bids: [{ price: '0.9000000', amount: '100.0000000' }],
    asks: [{ price: '1.1000000', amount: '50.0000000' }],
    base: { asset_type: 'native' },
    counter: { asset_type: 'native' },
  };
}

/* ------------------------------------------------------------------ */
/* rpc.Server mock                                                     */
/* ------------------------------------------------------------------ */

export function createRpcMock() {
  const mock = {
    /** URL passed to the most recently constructed `rpc.Server`. */
    lastUrl: '',
    simulateTransaction: vi.fn(),
    getAccount: vi.fn(),
    sendTransaction: vi.fn(),
    getTransaction: vi.fn(),
    getEvents: vi.fn(),
    getLedgerEntries: vi.fn(),
    Server: undefined as unknown as new (url: string) => object,
    reset() {
      mock.lastUrl = '';
      mock.simulateTransaction.mockReset();
      mock.getAccount.mockReset();
      mock.sendTransaction.mockReset();
      mock.getTransaction.mockReset();
      mock.getEvents.mockReset();
      mock.getLedgerEntries.mockReset();
    },
  };
  mock.Server = class MockRpcServer {
    constructor(url: string) {
      mock.lastUrl = url;
    }
    simulateTransaction(tx: unknown) {
      return mock.simulateTransaction(tx);
    }
    getAccount(address: string) {
      return mock.getAccount(address);
    }
    sendTransaction(tx: unknown) {
      return mock.sendTransaction(tx);
    }
    getTransaction(hash: string) {
      return mock.getTransaction(hash);
    }
    getEvents(request: unknown) {
      return mock.getEvents(request);
    }
    getLedgerEntries(...keys: unknown[]) {
      return mock.getLedgerEntries(...keys);
    }
  };
  return mock;
}
export type RpcMock = ReturnType<typeof createRpcMock>;

/** Successful simulation result (shape accepted by `rpc.Api.isSimulationSuccess`). */
export function simulateSuccess(overrides: Record<string, unknown> = {}) {
  return {
    id: '1',
    latestLedger: 100,
    events: [],
    _parsed: true,
    transactionData: {},
    minResourceFee: '100',
    cost: { cpuInsns: '0', memBytes: '0' },
    ...overrides,
  };
}

/** Simulation that requires a ledger-entry restore first. */
export function simulateRestore(minResourceFee = '5000') {
  return simulateSuccess({
    restorePreamble: { minResourceFee, transactionData: {} },
  });
}

/** Simulation error result. */
export function simulateError(error = 'HostError: simulated failure') {
  return { id: '1', latestLedger: 100, events: [], _parsed: true, error };
}

export function eventsResponse(events: Array<Record<string, unknown>> = []) {
  return { latestLedger: 100, events };
}

export function ledgerEntriesResponse(entries: Array<Record<string, unknown>> = []) {
  return { latestLedger: 100, entries };
}

/* ------------------------------------------------------------------ */
/* SDK module override                                                 */
/* ------------------------------------------------------------------ */

/**
 * Build the replacement for `@stellar/stellar-sdk` inside a `vi.mock` factory.
 * Everything real (Keypair, StrKey, Api helpers, ...) is preserved; only the
 * network-facing `Server` classes are swapped.
 */
export function mockStellarSdk(
  actual: Sdk,
  servers: { horizon?: HorizonMock; rpc?: RpcMock },
): Sdk {
  return {
    ...actual,
    Horizon: servers.horizon
      ? { ...actual.Horizon, Server: servers.horizon.Server as never }
      : actual.Horizon,
    rpc: servers.rpc ? { ...actual.rpc, Server: servers.rpc.Server as never } : actual.rpc,
  };
}

/* ------------------------------------------------------------------ */
/* act() warning detector                                              */
/* ------------------------------------------------------------------ */

const ACT_WARNING =
  /not wrapped in act\(|The current testing environment is not configured to support act/;

/**
 * Record `console.error` calls matching React's act() warnings for the
 * duration of the callback-less scope; returns accessors for the caller.
 */
export function createActWarningDetector() {
  const warnings: string[] = [];
  let original: typeof console.error | undefined;
  return {
    warnings,
    start() {
      warnings.length = 0;
      const previous = console.error;
      original = previous;
      console.error = (...args: unknown[]) => {
        const text = args.map(String).join(' ');
        if (ACT_WARNING.test(text)) warnings.push(text);
        else previous(...args);
      };
    },
    stop() {
      if (original) console.error = original;
      original = undefined;
    },
  };
}

/**
 * Register hooks that fail any test during which React logs an
 * `not wrapped in act(...)` console error. Call at the top level of a test
 * file or from a vitest `setupFiles` entry.
 */
export function failOnActWarnings() {
  const detector = createActWarningDetector();
  beforeEach(() => detector.start());
  afterEach(() => {
    detector.stop();
    expect(detector.warnings, 'unexpected React act() warnings').toEqual([]);
  });
}
