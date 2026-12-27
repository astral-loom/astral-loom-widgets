import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { Keypair, StrKey, nativeToScVal } from '@stellar/stellar-sdk';

const rpc = await vi.hoisted(async () => {
  const m = await import('../../test-utils/stellar-mocks');
  return m.createRpcMock();
});

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const { mockStellarSdk } = await import('../../test-utils/stellar-mocks');
  return mockStellarSdk(await importOriginal<typeof import('@stellar/stellar-sdk')>(), { rpc });
});

import { SorobanContractUI } from '../SorobanContractUI';

const validContractId = StrKey.encodeContract(Buffer.alloc(32, 9));
const validAccount = Keypair.random().publicKey();

describe('SorobanContractUI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.reset();
  });

  afterEach(() => {
    cleanup();
  });

  it('cancels simulation backoff on an RPC change and permits another submission', async () => {
    vi.useFakeTimers();
    try {
      rpc.simulateTransaction.mockRejectedValueOnce({ status: 503 });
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
      expect(rpc.simulateTransaction).toHaveBeenCalledOnce();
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

  it('defaults the heading to h3 and supports a custom heading level', () => {
    const { rerender } = render(<SorobanContractUI contractId={validContractId} />);

    expect(screen.getByRole('heading', { level: 3 }).textContent).toContain('Soroban Contract:');

    rerender(<SorobanContractUI contractId={validContractId} headingLevel={2} />);
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.tagName).toBe('H2');
    expect(heading.textContent).toContain('Soroban Contract:');
  });

  it('prefills method and arguments for an embedded contract example', () => {
    const args = `"address:${validAccount}"`;
    render(
      <SorobanContractUI contractId={validContractId} initialMethod="balance" initialArgs={args} />,
    );

    expect((screen.getByLabelText('Method Name') as HTMLInputElement).value).toBe('balance');
    expect((screen.getByLabelText(/Arguments/i) as HTMLInputElement).value).toBe(args);
  });

  it('simulates contract call with typed args and decodes BigInt ScVal safely', async () => {
    rpc.simulateTransaction.mockResolvedValueOnce({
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
    expect(screen.getByRole('status').textContent).toBe('Simulation succeeded');
    expect(resultBox.textContent).toContain('Simulation Success:');
    expect(rpc.lastUrl).toBe('https://soroban-testnet.stellar.org');

    const successIcon = document.querySelector('.result-box svg');
    expect(successIcon).toBeTruthy();
    expect(successIcon?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows accessible error on invalid JSON args, RPC simulation error, and restore required', async () => {
    render(<SorobanContractUI contractId={validContractId} network="mainnet" />);

    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'transfer' } });
    fireEvent.change(screen.getByLabelText(/Arguments/i), { target: { value: '{broken' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('valid JSON values');

    rpc.simulateTransaction.mockResolvedValueOnce({
      id: '2',
      latestLedger: 1200,
      error: 'HostError: Error(Contract, #2)',
    });
    fireEvent.change(screen.getByLabelText(/Arguments/i), { target: { value: '42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect((await screen.findByRole('alert')).textContent).toContain('HostError');
    expect(screen.getByRole('status').textContent).toBe('Simulation failed');
    expect(rpc.lastUrl).toBe('https://mainnet.sorobanrpc.com');

    rpc.simulateTransaction.mockResolvedValueOnce({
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
    rpc.simulateTransaction.mockResolvedValueOnce({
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
    expect(rpc.lastUrl).toBe('https://custom.soroban.rpc');

    rpc.simulateTransaction.mockResolvedValueOnce({
      id: '5',
      latestLedger: 1200,
    });
    fireEvent.change(argsInput, { target: { value: '' } });
    fireEvent.click(submitBtn);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Simulation failed or is not ready',
    );
  });
  it('binds invalid JSON args via aria-invalid/aria-describedby and focuses the alert', async () => {
    render(<SorobanContractUI contractId={validContractId} />);
    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'transfer' } });
    const args = screen.getByLabelText(/Arguments/i);
    expect(args.getAttribute('aria-invalid')).toBeNull();
    fireEvent.change(args, { target: { value: '{broken' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    const alert = await screen.findByRole('alert');
    expect(args.getAttribute('aria-invalid')).toBe('true');
    const describedBy = args.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)?.textContent).toContain('valid JSON values');
    expect(document.activeElement).toBe(alert);
    expect(rpc.simulateTransaction).not.toHaveBeenCalled();

    fireEvent.change(args, { target: { value: '42' } });
    expect(args.getAttribute('aria-invalid')).toBeNull();
    expect(args.getAttribute('aria-describedby')).toBeNull();
  });

  it('rejects empty or whitespace-only method names with field-level error', async () => {
    render(<SorobanContractUI contractId={validContractId} />);
    const methodInput = screen.getByLabelText('Method Name');
    fireEvent.change(methodInput, { target: { value: '   ' } });
    expect(
      (screen.getByRole('button', { name: 'Simulate Invocation' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.blur(methodInput);

    expect((await screen.findByRole('alert')).textContent).toContain('Method name is required');
    expect(methodInput.getAttribute('aria-invalid')).toBe('true');
    const id = methodInput.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)?.textContent).toBe('Method name is required');
    expect(rpc.simulateTransaction).not.toHaveBeenCalled();
  });

  it('toggles an accessible syntax helper linked via aria-describedby', () => {
    render(<SorobanContractUI contractId={validContractId} />);
    const args = screen.getByLabelText(/Arguments/i);
    const toggle = screen.getByRole('button', { name: 'Show syntax help' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(args.getAttribute('aria-describedby')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const help = document.getElementById(args.getAttribute('aria-describedby') ?? '');
    expect(help?.textContent).toContain('address:G...');
    expect(help?.textContent).toContain('i128:100');
    expect(help?.textContent).toContain('bool:true');

    fireEvent.click(screen.getByRole('button', { name: 'Hide syntax help' }));
    expect(args.getAttribute('aria-describedby')).toBeNull();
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
    rpc.simulateTransaction.mockResolvedValueOnce({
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
    await waitFor(() => expect(document.activeElement).toBe(region));
  });

  it('flags the form busy while simulating and announces it politely', async () => {
    let finish!: () => void;
    rpc.simulateTransaction.mockReturnValueOnce(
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
