import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair, StrKey, nativeToScVal } from '@stellar/stellar-sdk';
import { expectAccessible } from '../../__tests__/a11y';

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
    expect(document.activeElement).toBe(region);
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

describe('SorobanContractUI history, replay, and result actions (#110)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.reset();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('persists invocations per network:contractId, caps by maxHistoryItems, replays, and clears history', async () => {
    const retval1 = nativeToScVal(42, { type: 'u32' });
    const retval2 = nativeToScVal(99, { type: 'u32' });
    rpc.simulateTransaction
      .mockResolvedValueOnce({
        id: 'h1',
        latestLedger: 1,
        minResourceFee: '10',
        transactionData: {},
        result: { retval: retval1, auth: [] },
      })
      .mockResolvedValueOnce({
        id: 'h2',
        latestLedger: 2,
        error: 'HostError: Error(Contract, #5)',
      })
      .mockResolvedValueOnce({
        id: 'h3',
        latestLedger: 3,
        minResourceFee: '10',
        transactionData: {},
        result: { retval: retval2, auth: [] },
      });

    render(
      <SorobanContractUI
        contractId={validContractId}
        network="testnet"
        enableHistory
        maxHistoryItems={2}
      />,
    );

    const methodInput = screen.getByLabelText('Method Name') as HTMLInputElement;
    const argsInput = screen.getByLabelText(/Arguments/i) as HTMLInputElement;
    const submitBtn = screen.getByRole('button', { name: 'Simulate Invocation' });

    fireEvent.change(methodInput, { target: { value: 'get_balance' } });
    fireEvent.change(argsInput, { target: { value: '10' } });
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/42/)).toBeTruthy();

    fireEvent.change(methodInput, { target: { value: 'failing_op' } });
    fireEvent.change(argsInput, { target: { value: '' } });
    fireEvent.click(submitBtn);
    expect((await screen.findByRole('alert')).textContent).toContain('HostError');

    const toggle = screen.getByRole('button', { name: /Recent Calls \(2\)/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    // Replay the older successful call and verify inputs + re-simulation
    fireEvent.click(screen.getByRole('button', { name: 'Replay get_balance' }));
    expect(methodInput.value).toBe('get_balance');
    expect(argsInput.value).toBe('10');
    expect(await screen.findByText(/99/)).toBeTruthy();

    // History capped at maxHistoryItems=2 and persisted to localStorage
    const stored = JSON.parse(
      window.localStorage.getItem(`astral-loom:soroban-history:testnet:${validContractId}`) ?? '[]',
    ) as Array<{ method: string; status: string }>;
    expect(stored).toHaveLength(2);
    expect(stored[0]?.method).toBe('get_balance');
    expect(stored[0]?.status).toBe('success');
    expect(stored[1]?.method).toBe('failing_op');
    expect(stored[1]?.status).toBe('error');

    // Clear History empties both UI and localStorage
    fireEvent.click(screen.getByRole('button', { name: 'Clear History' }));
    expect(screen.getByText('No recent calls for this contract.')).toBeTruthy();
    expect(
      window.localStorage.getItem(`astral-loom:soroban-history:testnet:${validContractId}`),
    ).toBeNull();
  });

  it('supports Formatted / Raw XDR toggle and Copy Result button', async () => {
    const retval = nativeToScVal(777n, { type: 'i128' });
    const expectedXdr = retval.toXDR('base64');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    rpc.simulateTransaction.mockResolvedValueOnce({
      id: 'xdr-1',
      latestLedger: 1,
      minResourceFee: '10',
      transactionData: {},
      result: { retval, auth: [] },
    });

    render(<SorobanContractUI contractId={validContractId} />);
    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'supply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    const region = await screen.findByRole('region', { name: 'Simulation result' });
    expect(region.textContent).toContain('777');

    const rawBtn = screen.getByRole('button', { name: 'Raw XDR' });
    const formattedBtn = screen.getByRole('button', { name: 'Formatted' });
    expect(formattedBtn.getAttribute('aria-pressed')).toBe('true');
    expect(rawBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(rawBtn);
    expect(rawBtn.getAttribute('aria-pressed')).toBe('true');
    expect(region.textContent).toBe(expectedXdr);

    const copyBtn = screen.getByRole('button', { name: 'Copy simulation result' });
    await act(async () => {
      fireEvent.click(copyBtn);
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(expectedXdr);

    fireEvent.click(formattedBtn);
    expect(region.textContent).toContain('Simulation Success:');
  });

  it('works safely when localStorage throws SecurityError', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    rpc.simulateTransaction.mockResolvedValueOnce({
      id: 'sec-1',
      latestLedger: 1,
      minResourceFee: '10',
      transactionData: {},
      result: { retval: nativeToScVal(5, { type: 'u32' }), auth: [] },
    });

    render(<SorobanContractUI contractId={validContractId} enableHistory />);
    fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'ping' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));

    expect(await screen.findByText(/5/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Recent Calls \(1\)/ }));
    expect(screen.getByText('ping')).toBeTruthy();
  });

  it.each(['light', 'dark'] as const)(
    'passes WCAG 2.2 AA accessibility audit with history open and result shown in %s theme',
    async (theme) => {
      rpc.simulateTransaction.mockResolvedValueOnce({
        id: 'a11y-1',
        latestLedger: 1,
        minResourceFee: '10',
        transactionData: {},
        result: { retval: nativeToScVal(123, { type: 'u32' }), auth: [] },
      });

      const { container } = render(
        <div data-loom-theme={theme}>
          <SorobanContractUI contractId={validContractId} enableHistory />
        </div>,
      );

      fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'count' } });
      fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));
      await screen.findByText(/123/);
      fireEvent.click(screen.getByRole('button', { name: /Recent Calls \(1\)/ }));

      await expectAccessible(container);
    },
  );
});
