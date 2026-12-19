import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import {
  DEFAULT_FRIENDBOT_COOLDOWN_MS,
  FRIENDBOT_URLS,
  FriendbotFaucetButton,
  type FriendbotNetwork,
} from '../FriendbotFaucetButton';

const validKey = Keypair.random().publicKey();
const otherKey = Keypair.random().publicKey();

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

/** Horizon problem document Friendbot returns for an account that already exists. */
const alreadyFundedProblem = {
  type: 'https://stellar.org/horizon-errors/transaction_failed',
  title: 'Transaction Failed',
  status: 400,
  detail: 'createAccountAlreadyExist (AAAAAAAAAGT/////AAAAAQAAAAAAAAAA/////AAAAAA=)',
};

const fetchMock = vi.fn<typeof fetch>();
let consoleError: ReturnType<typeof vi.spyOn>;

/** Flushes pending promise callbacks (fetch resolution and state updates) inside act. */
async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function button(): HTMLButtonElement {
  return screen.getByRole('button') as HTMLButtonElement;
}

describe('FriendbotFaucetButton', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    consoleError = vi.spyOn(console, 'error');
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    // Zero React act(...) warnings or other console errors in every test.
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('disables the button and explains why when the public key is invalid', () => {
    render(<FriendbotFaucetButton publicKey="GNOTAKEY" />);
    const btn = button();
    expect(btn.disabled).toBe(true);
    const hintId = btn.getAttribute('aria-describedby');
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId as string)?.textContent).toMatch(
      /valid Stellar public key/,
    );
    fireEvent.click(btn);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects mainnet at runtime even when the type guard is bypassed', () => {
    render(
      <FriendbotFaucetButton
        publicKey={validKey}
        network={'mainnet' as unknown as FriendbotNetwork}
      />,
    );
    expect(button().disabled).toBe(true);
    expect(screen.getByText(/only available on Testnet and Futurenet/)).toBeTruthy();
    fireEvent.click(button());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('exposes an accessible, keyboard-focusable button with a custom label', () => {
    render(<FriendbotFaucetButton publicKey={validKey} label="Get test XLM" />);
    const btn = screen.getByRole('button', { name: 'Get test XLM' }) as HTMLButtonElement;
    expect(btn.type).toBe('button');
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute('aria-describedby')).toBeNull();
    btn.focus();
    expect(document.activeElement).toBe(btn);
  });

  it('funds on testnet, reports success and enforces the cooldown window', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { successful: true }));
    const onFunded = vi.fn();
    render(<FriendbotFaucetButton publicKey={validKey} onFunded={onFunded} cooldownMs={3000} />);

    fireEvent.click(button());
    expect(button().disabled).toBe(true);
    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('status').textContent).toMatch(/Requesting Testnet funds/);
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${FRIENDBOT_URLS.testnet}/?addr=${validKey}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(onFunded).toHaveBeenCalledWith(validKey);
    expect(screen.getByRole('status').textContent).toBe(
      'Account funded on Testnet. You can request again in 3s.',
    );

    // Still cooling down: clicks are ignored.
    expect(button().disabled).toBe(true);
    fireEvent.click(button());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByRole('status').textContent).toMatch(/again in 2s/);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(button().disabled).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('Account funded on Testnet.');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('uses the Futurenet Friendbot URL', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    render(<FriendbotFaucetButton publicKey={validKey} network="futurenet" cooldownMs={0} />);
    fireEvent.click(button());
    await flush();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${FRIENDBOT_URLS.futurenet}/?addr=${validKey}`);
    expect(screen.getByRole('status').textContent).toBe('Account funded on Futurenet.');
    // cooldownMs={0} disables the cooldown entirely.
    expect(button().disabled).toBe(false);
  });

  it('defaults to a 30 second cooldown', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    render(<FriendbotFaucetButton publicKey={validKey} />);
    fireEvent.click(button());
    await flush();
    expect(DEFAULT_FRIENDBOT_COOLDOWN_MS).toBe(30_000);
    expect(screen.getByRole('status').textContent).toMatch(/again in 30s/);
  });

  it('turns the Horizon "createAccountAlreadyExist" detail into a friendly message', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, alreadyFundedProblem));
    const onError = vi.fn();
    const onFunded = vi.fn();
    render(
      <FriendbotFaucetButton
        publicKey={validKey}
        onError={onError}
        onFunded={onFunded}
        cooldownMs={5000}
      />,
    );
    fireEvent.click(button());
    await flush();

    const status = screen.getByRole('status');
    expect(status.textContent).toMatch(/^This account is already funded on Testnet\./);
    expect(status.textContent).not.toMatch(/AAAA|createAccountAlreadyExist/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onError).toHaveBeenCalledWith('This account is already funded on Testnet.');
    expect(onFunded).not.toHaveBeenCalled();
    expect(button().disabled).toBe(true);
  });

  it('detects already-funded accounts from op_already_exists result codes', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, {
        title: 'Transaction Failed',
        detail: 'The transaction failed when submitted to the stellar network.',
        extras: { result_codes: { transaction: 'tx_failed', operations: ['op_already_exists'] } },
      }),
    );
    render(<FriendbotFaucetButton publicKey={validKey} network="futurenet" cooldownMs={0} />);
    fireEvent.click(button());
    await flush();
    expect(screen.getByRole('status').textContent).toBe(
      'This account is already funded on Futurenet.',
    );
  });

  it.each([
    [429, { title: 'Too Many Requests' }, /rate limiting requests/],
    [503, { title: 'Service Unavailable' }, /Testnet Friendbot is unavailable right now/],
    [
      400,
      { title: 'Bad Request', detail: 'AAAA raw xdr' },
      /could not fund this account \(Bad Request\)\./,
    ],
  ])('maps a %i response to a friendly alert', async (status, body, expected) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(status, body));
    const onError = vi.fn();
    render(<FriendbotFaucetButton publicKey={validKey} onError={onError} cooldownMs={0} />);
    fireEvent.click(button());
    await flush();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(expected);
    expect(alert.textContent).not.toMatch(/AAAA/);
    expect(onError).toHaveBeenCalledWith(alert.textContent);
  });

  it('handles a non-JSON error body', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>oops</html>', { status: 400 }));
    render(<FriendbotFaucetButton publicKey={validKey} cooldownMs={0} />);
    fireEvent.click(button());
    await flush();
    expect(screen.getByRole('alert').textContent).toBe('Friendbot could not fund this account.');
  });

  it('reports network failures and lets the user retry immediately', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const onError = vi.fn();
    render(<FriendbotFaucetButton publicKey={validKey} onError={onError} cooldownMs={10_000} />);
    fireEvent.click(button());
    await flush();
    expect(screen.getByRole('alert').textContent).toMatch(/Could not reach Friendbot/);
    expect(onError).toHaveBeenCalledTimes(1);
    // No cooldown after a request that never reached Friendbot.
    expect(button().disabled).toBe(false);
  });

  it('aborts the pending request and clears the cooldown timer on unmount', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    const onError = vi.fn();
    const first = render(<FriendbotFaucetButton publicKey={validKey} onError={onError} />);
    fireEvent.click(button());
    await flush();
    expect(signal?.aborted).toBe(false);
    first.unmount();
    expect(signal?.aborted).toBe(true);
    expect(onError).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    const second = render(<FriendbotFaucetButton publicKey={validKey} cooldownMs={5000} />);
    fireEvent.click(button());
    await flush();
    expect(vi.getTimerCount()).toBe(1);
    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('aborts an in-flight request and resets feedback when publicKey changes', async () => {
    let signal: AbortSignal | undefined;
    let resolveFetch: (r: Response) => void = () => {};
    fetchMock.mockImplementationOnce((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    });
    const onFunded = vi.fn();
    const view = render(<FriendbotFaucetButton publicKey={validKey} onFunded={onFunded} />);
    fireEvent.click(button());
    await flush();

    view.rerender(<FriendbotFaucetButton publicKey={otherKey} onFunded={onFunded} />);
    expect(signal?.aborted).toBe(true);
    expect(button().disabled).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('');

    // A late response for the old key is ignored.
    resolveFetch(jsonResponse(200, {}));
    await flush();
    expect(onFunded).not.toHaveBeenCalled();
  });
});
