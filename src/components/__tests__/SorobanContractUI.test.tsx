import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair, StrKey, nativeToScVal } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  rpcUrl: '',
  simulateMock: vi.fn(),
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
        simulateTransaction(tx: unknown) {
          return state.simulateMock(tx);
        }
      },
    },
  };
});

import { SorobanContractUI } from '../SorobanContractUI';

const validContractId = StrKey.encodeContract(Buffer.alloc(32, 9));
const validAccount = Keypair.random().publicKey();

describe('SorobanContractUI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.rpcUrl = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('cancels simulation backoff on an RPC change and permits another submission', async () => {
    vi.useFakeTimers();
    try {
      state.simulateMock.mockRejectedValueOnce({ status: 503 });
      const view = render(<SorobanContractUI contractId={validContractId} />);
      fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'balance' } });
      fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));
      await act(async () => {});
      expect(vi.getTimerCount()).toBe(1);
      view.rerender(
        <SorobanContractUI contractId={validContractId} rpcUrl="https://other.example" />,
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(state.simulateMock).toHaveBeenCalledOnce();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        (screen.getByRole('button', { name: 'Simulate Invocation' }) as HTMLButtonElement).disabled,
      ).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders an alert when contractId is not a valid Soroban C-address', () => {
    render(<SorobanContractUI contractId="INVALID_CONTRACT" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Soroban Contract ID');
  });

  it('simulates contract call with typed args and decodes BigInt ScVal safely', async () => {
    state.simulateMock.mockResolvedValueOnce({
      id: '1',
      latestLedger: 1200,
      minResourceFee: '999',
      transactionData: {},
      result: {
        retval: nativeToScVal(123456789012345n, { type: 'i128' }),
        auth: [],
      },
    });

    render(<SorobanContractUI contractId={validContractId} network="testnet" />);

    const methodInput = screen.getByLabelText('Method Name');
    const argsInput = screen.getByLabelText(/Arguments/i);
    const submitBtn = screen.getByRole('button', { name: 'Simulate Invocation' });

    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(methodInput, { target: { value: 'balance' } });
    fireEvent.change(argsInput, { target: { value: `"address:${validAccount}"` } });
    fireEvent.click(submitBtn);

    const resultBox = await screen.findByText(/123456789012345/);
    expect(resultBox.textContent).toContain('Simulation Success:');
    expect(state.rpcUrl).toBe('https://soroban-testnet.stellar.org');
  });

  it('shows accessible error on invalid JSON args, RPC simulation error, and restore required', async () => {
    render(<SorobanContractUI contractId={validContractId} network="mainnet" />);

    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'transfer' } });
    fireEvent.change(screen.getByLabelText(/Arguments/i), { target: { value: '{broken' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('valid JSON values');

    state.simulateMock.mockResolvedValueOnce({
      id: '2',
      latestLedger: 1200,
      error: 'HostError: Error(Contract, #2)',
    });
    fireEvent.change(screen.getByLabelText(/Arguments/i), { target: { value: '42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('HostError');
    expect(state.rpcUrl).toBe('https://mainnet.sorobanrpc.com');

    state.simulateMock.mockResolvedValueOnce({
      id: '3',
      latestLedger: 1200,
      minResourceFee: '100',
      transactionData: {},
      restorePreamble: { minResourceFee: '850', transactionData: {} },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('must be restored first');
  });

  it('encodes all typed prefixes and raw Stellar addresses, and handles void/fallback simulation results', async () => {
    state.simulateMock.mockResolvedValueOnce({
      id: '4',
      latestLedger: 1200,
      minResourceFee: '100',
      transactionData: {},
      result: { auth: [] },
    });

    render(<SorobanContractUI contractId={validContractId} rpcUrl="https://custom.soroban.rpc" />);

    const methodInput = screen.getByLabelText('Method Name');
    const argsInput = screen.getByLabelText(/Arguments/i);
    const submitBtn = screen.getByRole('button', { name: 'Simulate Invocation' });

    fireEvent.change(methodInput, { target: { value: 'multi_arg' } });
    fireEvent.change(argsInput, {
      target: {
        value: [
          '"void:"',
          '"bool:true"',
          '"u32:7"',
          '"i32:-3"',
          '"u64:42"',
          '"i128:-99"',
          '"symbol:ok"',
          '"string:hello"',
          `"${validAccount}"`,
          `"${validContractId}"`,
        ].join(', '),
      },
    });
    fireEvent.click(submitBtn);

    const noRetvalBox = await screen.findByText(/Simulation Success: \(no return value\)/);
    expect(noRetvalBox).toBeTruthy();
    expect(state.rpcUrl).toBe('https://custom.soroban.rpc');

    state.simulateMock.mockResolvedValueOnce({
      id: '5',
      latestLedger: 1200,
    });
    fireEvent.change(argsInput, { target: { value: '' } });
    fireEvent.click(submitBtn);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Simulation failed or is not ready',
    );
  });
});

describe('SorobanContractUI accessibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('explains the disabled submit button and marks the method as required', () => {
    render(<SorobanContractUI contractId={validContractId} />);
    const submit = screen.getByRole('button', { name: 'Simulate Invocation' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    const hintId = submit.getAttribute('aria-describedby') as string;
    expect(document.getElementById(hintId)?.textContent).toContain('Enter a method name');
    expect(screen.getByLabelText('Method Name').getAttribute('aria-required')).toBe('true');

    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'balance' } });
    expect(submit.hasAttribute('aria-describedby')).toBe(false);
  });

  it('moves focus to the labelled result region after a successful simulation', async () => {
    state.simulateMock.mockResolvedValueOnce({
      id: '1',
      latestLedger: 1,
      minResourceFee: '1',
      transactionData: {},
      result: { retval: nativeToScVal(7, { type: 'u32' }), auth: [] },
    });
    render(<SorobanContractUI contractId={validContractId} />);
    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'count' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    const region = await screen.findByRole('region', { name: 'Simulation result' });
    expect(region.textContent).toContain('Simulation Success');
    expect(document.activeElement).toBe(region);
  });

  it('flags the form busy while simulating and announces it politely', async () => {
    let finish!: () => void;
    state.simulateMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ id: '1', latestLedger: 1, error: 'boom' });
      }),
    );
    const { container } = render(<SorobanContractUI contractId={validContractId} />);
    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'count' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect(container.querySelector('form')?.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('Simulating');

    await act(async () => {
      finish();
    });
    expect((await screen.findByRole('alert')).textContent).toContain('boom');
    expect(container.querySelector('form')?.getAttribute('aria-busy')).toBe('false');
  });
});
