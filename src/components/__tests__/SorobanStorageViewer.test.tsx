import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { Address, StrKey, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  rpcUrl: '',
  getLedgerEntriesMock: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    rpc: {
      ...actual.rpc,
      Server: class MockRpcServer {
        constructor(url: string) {
          state.rpcUrl = url;
        }
        getLedgerEntries(...keys: unknown[]) {
          return state.getLedgerEntriesMock(...keys);
        }
      },
    },
  };
});

import { SorobanStorageViewer } from '../SorobanStorageViewer';

const validContractId = StrKey.encodeContract(Buffer.alloc(32, 9));
const LATEST_LEDGER = 1_000;

function ledgerEntry(key: xdr.LedgerKey, val: xdr.ScVal, liveUntilLedgerSeq: number) {
  if (key.type !== 'contractData') throw new Error('expected contract data key');
  return {
    key,
    val: xdr.LedgerEntryData.contractData(
      new xdr.ContractDataEntry({
        ext: xdr.ExtensionPoint.v0(),
        contract: Address.fromString(validContractId).toScAddress(),
        key: key.contractData.key,
        durability: key.contractData.durability,
        val,
      }),
    ),
    lastModifiedLedgerSeq: 900,
    liveUntilLedgerSeq,
  };
}

function instanceValue() {
  return xdr.ScVal.scvContractInstance(
    new xdr.ScContractInstance({
      executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.alloc(32, 1)),
      storage: [
        new xdr.ScMapEntry({
          key: nativeToScVal('admin', { type: 'symbol' }),
          val: nativeToScVal(123456789012345n, { type: 'i128' }),
        }),
        new xdr.ScMapEntry({
          key: nativeToScVal('paused', { type: 'symbol' }),
          val: nativeToScVal(false, { type: 'bool' }),
        }),
      ],
    }),
  );
}

// Echoes back an entry for every requested key except the `missing` symbol,
// so the component's own key encoding is what gets exercised.
function mockLedgerEntries(...keys: xdr.LedgerKey[]) {
  const entries = keys.flatMap((key) => {
    if (key.type !== 'contractData') return [];
    const scKey = key.contractData.key;
    if (scKey.type === 'scvLedgerKeyContractInstance') {
      return [ledgerEntry(key, instanceValue(), LATEST_LEDGER + 200_000)];
    }
    const name = String(scValToNative(scKey));
    if (name === 'missing') return [];
    if (name === 'balance') {
      return [
        ledgerEntry(
          key,
          nativeToScVal(98765432109876543210n, { type: 'i128' }),
          LATEST_LEDGER + 50_000,
        ),
      ];
    }
    if (name === 'session') {
      return [ledgerEntry(key, nativeToScVal('active', { type: 'string' }), LATEST_LEDGER + 100)];
    }
    if (name === 'stale') {
      return [ledgerEntry(key, nativeToScVal(1, { type: 'u32' }), LATEST_LEDGER - 5)];
    }
    return [ledgerEntry(key, nativeToScVal(7, { type: 'u32' }), LATEST_LEDGER + 300_000)];
  });
  return Promise.resolve({ entries, latestLedger: LATEST_LEDGER });
}

describe('SorobanStorageViewer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.rpcUrl = '';
    state.getLedgerEntriesMock.mockImplementation(mockLedgerEntries);
  });

  afterEach(() => {
    cleanup();
  });

  it('renders an alert when contractId is not a valid Soroban C-address', () => {
    render(<SorobanStorageViewer contractId="INVALID_CONTRACT" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Soroban Contract ID');
    expect(state.getLedgerEntriesMock).not.toHaveBeenCalled();
  });

  it('inspects instance, persistent and temporary entries with TTL and days left', async () => {
    render(
      <SorobanStorageViewer
        contractId={validContractId}
        network="testnet"
        keys={[
          { label: 'Token balance', key: 'balance', durability: 'persistent' },
          { key: 'session', durability: 'temporary' },
        ]}
      />,
    );

    expect(await screen.findByText('Instance storage')).toBeTruthy();
    // Instance storage map, decoded with BigInt values intact.
    expect(screen.getByText('"admin"')).toBeTruthy();
    expect(screen.getByText(/123456789012345/)).toBeTruthy();
    expect(screen.getByText('"paused"')).toBeTruthy();

    expect(screen.getByText('Token balance')).toBeTruthy();
    expect(screen.getByText(/98765432109876543210/)).toBeTruthy();
    expect(screen.getByText(/50,000 ledgers remaining/)).toBeTruthy();
    expect(screen.getByText(/about 2\.9 days until archival/)).toBeTruthy();
    expect(screen.getByText(/expires within about a week/)).toBeTruthy();

    expect(screen.getByText('session')).toBeTruthy();
    expect(screen.getByText(/100 ledgers remaining/)).toBeTruthy();
    expect(screen.getByText(/expires within about a day/)).toBeTruthy();

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(3);
    expect(bars[1]?.getAttribute('aria-valuenow')).toBe('50000');
    expect(state.rpcUrl).toBe('https://soroban-testnet.stellar.org');
    expect(screen.getByText(/latest ledger 1,000/)).toBeTruthy();
  });

  it('handles missing and expired keys without crashing', async () => {
    render(
      <SorobanStorageViewer
        contractId={validContractId}
        rpcUrl="https://custom.soroban.rpc"
        keys={[
          { key: 'missing', durability: 'persistent' },
          { key: 'stale', durability: 'temporary' },
        ]}
      />,
    );

    expect(await screen.findByText(/Not found/)).toBeTruthy();
    expect(screen.getByText(/Expired\. This entry is past its live-until ledger/)).toBeTruthy();
    expect(state.rpcUrl).toBe('https://custom.soroban.rpc');
  });

  it('looks up a typed key from the lookup bar', async () => {
    render(<SorobanStorageViewer contractId={validContractId} network="mainnet" />);
    await screen.findByText('Instance storage');

    fireEvent.change(screen.getByLabelText('Storage key'), {
      target: { value: 'symbol:counter' },
    });
    fireEvent.change(screen.getByLabelText('Durability'), { target: { value: 'temporary' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));

    expect(await screen.findByText('symbol:counter')).toBeTruthy();
    expect(screen.getByText(/300,000 ledgers remaining/)).toBeTruthy();
    expect(state.rpcUrl).toBe('https://mainnet.sorobanrpc.com');
  });

  it('shows a lookup error for an unencodable key and an alert when RPC fails', async () => {
    render(<SorobanStorageViewer contractId={validContractId} />);
    await screen.findByText('Instance storage');

    fireEvent.change(screen.getByLabelText('Storage key'), {
      target: { value: 'address:not-an-address' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be encoded');

    state.getLedgerEntriesMock.mockRejectedValueOnce(new Error('RPC unavailable'));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('RPC unavailable')).toBeTruthy();
  });

  it('renders inside a dark theme container with labelled controls', async () => {
    const { container } = render(
      <div data-loom-theme="dark">
        <SorobanStorageViewer contractId={validContractId} />
      </div>,
    );
    await screen.findByText('Instance storage');
    expect(
      container.querySelector('[data-loom-theme="dark"] .soroban-storage-viewer'),
    ).toBeTruthy();
    const section = screen.getByRole('region', { name: 'Soroban contract storage' });
    expect(within(section).getByLabelText('Storage key')).toBeTruthy();
    expect(within(section).getByLabelText('Durability')).toBeTruthy();
  });
});
