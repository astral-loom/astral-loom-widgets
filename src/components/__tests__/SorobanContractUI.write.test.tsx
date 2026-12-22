import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  Account,
  Keypair,
  SorobanDataBuilder,
  StrKey,
  Transaction,
  nativeToScVal,
  rpc,
} from '@stellar/stellar-sdk';

const rpcMock = await vi.hoisted(async () => {
  const m = await import('../../test-utils/stellar-mocks');
  return m.createRpcMock();
});

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const { mockStellarSdk } = await import('../../test-utils/stellar-mocks');
  return mockStellarSdk(await importOriginal<typeof import('@stellar/stellar-sdk')>(), {
    rpc: rpcMock,
  });
});

import { SorobanContractUI, type SorobanWalletAdapter } from '../SorobanContractUI';

const validContractId = StrKey.encodeContract(Buffer.alloc(32, 9));
const walletPublicKey = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 21)).publicKey();
const TX_HASH = 'a'.repeat(64);

function simulateSuccess(returnValue: number) {
  const data = new SorobanDataBuilder();
  data.setResources(0, 0, 0);
  data.setResourceFee('100');
  return {
    id: '1',
    latestLedger: 1200,
    events: [],
    _parsed: true,
    transactionData: data,
    minResourceFee: '100',
    result: { retval: nativeToScVal(returnValue, { type: 'i32' }), auth: [] },
  };
}

function makeWallet(overrides: Partial<SorobanWalletAdapter> = {}): SorobanWalletAdapter {
  return {
    getPublicKey: vi.fn(async () => walletPublicKey),
    connect: vi.fn(async () => walletPublicKey),
    signTransaction: vi.fn(async (tx: Transaction) => tx.toXDR()),
    ...overrides,
  };
}

function setupSuccessfulWrite() {
  rpcMock.getAccount.mockResolvedValue(new Account(walletPublicKey, '7'));
  rpcMock.simulateTransaction.mockResolvedValue(simulateSuccess(42));
  rpcMock.sendTransaction.mockResolvedValue({
    status: 'PENDING',
    hash: TX_HASH,
    latestLedger: 1201,
    latestLedgerCloseTime: 1700000000,
  });
  rpcMock.getTransaction.mockResolvedValue({
    status: rpc.Api.GetTransactionStatus.SUCCESS,
    txHash: TX_HASH,
    latestLedger: 1202,
    latestLedgerCloseTime: 1700000010,
    oldestLedger: 1,
    oldestLedgerCloseTime: 0,
    ledger: 1202,
    createdAt: 1700000010,
    applicationOrder: 1,
    feeBump: false,
    returnValue: nativeToScVal(43, { type: 'i32' }),
  });
}

function renderExecute(walletAdapter: SorobanWalletAdapter, onTxConfirmed = vi.fn()) {
  const view = render(
    <SorobanContractUI
      contractId={validContractId}
      walletAdapter={walletAdapter}
      onTxConfirmed={onTxConfirmed}
      initialMode="execute"
      initialMethod="increment"
    />,
  );
  return { ...view, onTxConfirmed };
}

describe('SorobanContractUI wallet write mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcMock.reset();
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps read-only behavior and hides the mode toggle without a wallet adapter', () => {
    render(<SorobanContractUI contractId={validContractId} />);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByRole('button', { name: 'Simulate Invocation' })).toBeTruthy();
  });

  it('shows an accessible mode toggle with a wallet adapter and switches submit behavior', async () => {
    const wallet = makeWallet();
    renderExecute(wallet);

    expect(screen.getByRole('radiogroup')).toBeTruthy();
    expect(screen.getByLabelText('Execute (write)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Execute Invocation' })).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Simulate (read)'));
    expect(screen.getByRole('button', { name: 'Simulate Invocation' })).toBeTruthy();
    expect((screen.getByLabelText('Simulate (read)') as HTMLInputElement).checked).toBe(true);
  });

  it('executes through simulate, assemble, sign, send and poll, then reports confirmation', async () => {
    const wallet = makeWallet();
    const { onTxConfirmed } = renderExecute(wallet);
    setupSuccessfulWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Execute Invocation' }));

    const matches = await screen.findAllByText(/Transaction confirmed/);
    const result = matches.find((el) => el.textContent?.includes(TX_HASH));
    expect(result).toBeTruthy();
    expect(result?.textContent).toContain('Ledger: 1202');
    expect(screen.getByRole('region', { name: 'Simulation result' }).textContent).toContain(
      'Return value: 43',
    );
    expect(rpcMock.getAccount).toHaveBeenCalledWith(walletPublicKey);
    expect(rpcMock.simulateTransaction).toHaveBeenCalledOnce();
    expect(wallet.signTransaction).toHaveBeenCalledOnce();
    const signedTx = (wallet.signTransaction as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as Transaction;
    expect(signedTx.source).toBe(walletPublicKey);
    expect(rpcMock.sendTransaction).toHaveBeenCalledOnce();
    expect(rpcMock.getTransaction).toHaveBeenCalledWith(TX_HASH);
    expect(onTxConfirmed).toHaveBeenCalledOnce();
    expect(onTxConfirmed).toHaveBeenCalledWith(
      expect.objectContaining({ hash: TX_HASH, ledger: 1202, returnValue: 43 }),
    );
    expect(screen.getByRole('status').textContent).toContain('Transaction confirmed');
  });

  it('connects when getPublicKey returns an empty string', async () => {
    const wallet = makeWallet({
      getPublicKey: vi.fn(async () => ''),
      connect: vi.fn(async () => walletPublicKey),
    });
    renderExecute(wallet);
    setupSuccessfulWrite();

    fireEvent.click(screen.getByRole('button', { name: 'Execute Invocation' }));
    const matches = await screen.findAllByText(/Transaction confirmed/);
    expect(matches.some((el) => el.textContent?.includes(TX_HASH))).toBe(true);
    expect(wallet.connect).toHaveBeenCalledOnce();
  });

  it('surfaces wallet rejection during signing without sending', async () => {
    const wallet = makeWallet({
      signTransaction: vi.fn(async () => {
        throw new Error('User rejected the request');
      }),
    });
    renderExecute(wallet);
    rpcMock.getAccount.mockResolvedValue(new Account(walletPublicKey, '7'));
    rpcMock.simulateTransaction.mockResolvedValue(simulateSuccess(1));

    fireEvent.click(screen.getByRole('button', { name: 'Execute Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Wallet rejected or failed to sign the transaction',
    );
    expect(rpcMock.sendTransaction).not.toHaveBeenCalled();
  });

  it('surfaces wallet connection failure before any RPC write', async () => {
    const wallet = makeWallet({
      getPublicKey: vi.fn(async () => {
        throw new Error('Wallet locked');
      }),
    });
    renderExecute(wallet);

    fireEvent.click(screen.getByRole('button', { name: 'Execute Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Wallet connection failed');
    expect(rpcMock.getAccount).not.toHaveBeenCalled();
    expect(rpcMock.sendTransaction).not.toHaveBeenCalled();
  });

  it('handles simulation restore and simulation errors in execute mode', async () => {
    const wallet = makeWallet();
    renderExecute(wallet);
    rpcMock.getAccount.mockResolvedValue(new Account(walletPublicKey, '7'));
    rpcMock.simulateTransaction.mockResolvedValue({
      id: '1',
      latestLedger: 1200,
      events: [],
      _parsed: true,
      transactionData: new SorobanDataBuilder(),
      minResourceFee: '100',
      result: { retval: nativeToScVal(1, { type: 'i32' }), auth: [] },
      restorePreamble: { minResourceFee: '850', transactionData: new SorobanDataBuilder() },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Execute Invocation' }));
    expect((await screen.findByRole('alert')).textContent).toContain('must be restored first');
    expect(wallet.signTransaction).not.toHaveBeenCalled();

    rpcMock.simulateTransaction.mockResolvedValue({
      id: '2',
      latestLedger: 1200,
      events: [],
      _parsed: true,
      error: 'HostError: Error(Contract, #2)',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Execute Invocation' }));
    expect((await screen.findByRole('alert')).textContent).toContain('HostError');
  });

  it('reports a FAILED on-chain receipt and does not call onTxConfirmed', async () => {
    const wallet = makeWallet();
    const { onTxConfirmed } = renderExecute(wallet);
    rpcMock.getAccount.mockResolvedValue(new Account(walletPublicKey, '7'));
    rpcMock.simulateTransaction.mockResolvedValue(simulateSuccess(1));
    rpcMock.sendTransaction.mockResolvedValue({
      status: 'PENDING',
      hash: TX_HASH,
      latestLedger: 1201,
      latestLedgerCloseTime: 1700000000,
    });
    rpcMock.getTransaction.mockResolvedValue({
      status: rpc.Api.GetTransactionStatus.FAILED,
      txHash: TX_HASH,
      latestLedger: 1202,
      latestLedgerCloseTime: 1700000010,
      oldestLedger: 1,
      oldestLedgerCloseTime: 0,
      ledger: 1202,
      createdAt: 1700000010,
      applicationOrder: 1,
      feeBump: false,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Execute Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Transaction failed on-chain');
    expect(onTxConfirmed).not.toHaveBeenCalled();
  });

  it('cancels polling on unmount without state updates or leaked timers', async () => {
    vi.useFakeTimers();
    try {
      const wallet = makeWallet();
      const { unmount } = renderExecute(wallet);
      rpcMock.getAccount.mockResolvedValue(new Account(walletPublicKey, '7'));
      rpcMock.simulateTransaction.mockResolvedValue(simulateSuccess(1));
      rpcMock.sendTransaction.mockResolvedValue({
        status: 'PENDING',
        hash: TX_HASH,
        latestLedger: 1201,
        latestLedgerCloseTime: 1700000000,
      });
      rpcMock.getTransaction.mockResolvedValue({
        status: rpc.Api.GetTransactionStatus.NOT_FOUND,
        txHash: TX_HASH,
        latestLedger: 1201,
        latestLedgerCloseTime: 1700000000,
        oldestLedger: 1,
        oldestLedgerCloseTime: 0,
      });

      fireEvent.click(screen.getByRole('button', { name: 'Execute Invocation' }));
      await act(async () => {});
      expect(screen.getAllByText(/Waiting for confirmation/).length).toBeGreaterThan(0);
      expect(vi.getTimerCount()).toBeGreaterThan(0);

      unmount();
      expect(vi.getTimerCount()).toBe(0);
      const callsAfterUnmount = rpcMock.getTransaction.mock.calls.length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(rpcMock.getTransaction.mock.calls.length).toBe(callsAfterUnmount);
    } finally {
      vi.useRealTimers();
    }
  });
});
