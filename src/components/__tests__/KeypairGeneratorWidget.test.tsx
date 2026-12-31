import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { KeypairGeneratorWidget } from '../KeypairGeneratorWidget';

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const PUBLIC_KEY = /^G[A-Z2-7]{55}$/;
const SECRET_KEY = /S[A-Z2-7]{55}/;

function fundButton(): HTMLButtonElement {
  return screen.getByRole('button', {
    name: /friendbot|funding\.\.\.|account funded/i,
  }) as HTMLButtonElement;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('KeypairGeneratorWidget', () => {
  it('generates a keypair and masks the secret key by default', async () => {
    const { container } = render(<KeypairGeneratorWidget />);
    expect(await screen.findByText(PUBLIC_KEY)).toBeTruthy();
    expect(container.textContent).not.toMatch(SECRET_KEY);
    expect(screen.getByText('Secret key hidden')).toBeTruthy();
  });

  it('reveals the secret key with a warning and hides it again', async () => {
    const { container } = render(<KeypairGeneratorWidget />);
    await screen.findByText(PUBLIC_KEY);
    const toggle = screen.getByRole('button', { name: 'Show secret key' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(toggle);
    expect(container.textContent).toMatch(SECRET_KEY);
    expect(screen.getByRole('alert').textContent).toMatch(/anyone who sees this secret key/i);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(toggle);
    expect(container.textContent).not.toMatch(SECRET_KEY);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the secret masked when showSecretToggle is false', async () => {
    const { container } = render(<KeypairGeneratorWidget showSecretToggle={false} />);
    await screen.findByText(PUBLIC_KEY);
    expect(screen.queryByRole('button', { name: 'Show secret key' })).toBeNull();
    expect(container.textContent).not.toMatch(SECRET_KEY);
  });

  it('reports the generated keypair through onAccountReady', async () => {
    const onAccountReady = vi.fn();
    render(<KeypairGeneratorWidget onAccountReady={onAccountReady} />);
    await waitFor(() => expect(onAccountReady).toHaveBeenCalledTimes(1));
    const keys = onAccountReady.mock.calls[0]?.[0];
    expect(keys.funded).toBe(false);
    expect(keys.publicKey).toMatch(PUBLIC_KEY);
    expect(keys.secretKey).toMatch(/^S[A-Z2-7]{55}$/);
  });

  it('funds the account through the Testnet Friendbot', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    const onAccountReady = vi.fn();
    render(<KeypairGeneratorWidget onAccountReady={onAccountReady} />);
    const publicKey = (await screen.findByText(PUBLIC_KEY)).textContent;

    fireEvent.click(fundButton());
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('Account funded on Testnet.'),
    );
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`https://friendbot.stellar.org/?addr=${publicKey}`);
    expect(onAccountReady).toHaveBeenLastCalledWith(
      expect.objectContaining({ publicKey, funded: true }),
    );
    expect(fundButton().disabled).toBe(true);
  });

  it('uses the Futurenet Friendbot when asked to', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    render(<KeypairGeneratorWidget network="futurenet" />);
    await screen.findByText(PUBLIC_KEY);
    fireEvent.click(fundButton());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(
      /^https:\/\/friendbot-futurenet\.stellar\.org\/\?addr=G/,
    );
  });

  it.each([
    [400, { extras: { result_codes: { operations: ['op_already_exists'] } } }, /already funded/],
    [429, { title: 'Too Many Requests' }, /rate limiting/],
    [503, { title: 'Service Unavailable' }, /unavailable right now/],
    [400, { title: 'Bad Request' }, /could not fund this account \(HTTP 400\)/],
  ])('maps a %i response to a friendly alert', async (status, body, expected) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(status, body));
    render(<KeypairGeneratorWidget />);
    await screen.findByText(PUBLIC_KEY);
    fireEvent.click(fundButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(expected);
    expect(fundButton().disabled).toBe(false);
  });

  it('reports network failures and lets the user retry', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<KeypairGeneratorWidget />);
    await screen.findByText(PUBLIC_KEY);
    fireEvent.click(fundButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Could not reach Friendbot/);
    expect(fundButton().disabled).toBe(false);
  });

  it('aborts the in-flight request on unmount', async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    const view = render(<KeypairGeneratorWidget />);
    await screen.findByText(PUBLIC_KEY);
    fireEvent.click(fundButton());
    await waitFor(() => expect(signal).toBeDefined());
    expect(signal?.aborted).toBe(false);
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('generates a fresh unfunded keypair on request', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    render(<KeypairGeneratorWidget />);
    const first = (await screen.findByText(PUBLIC_KEY)).textContent;
    fireEvent.click(fundButton());
    await waitFor(() => expect(fundButton().disabled).toBe(true));

    fireEvent.click(screen.getByRole('button', { name: 'Generate new keypair' }));
    await waitFor(() => expect(screen.getByText(PUBLIC_KEY).textContent).not.toBe(first));
    expect(fundButton().disabled).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('refuses to run on mainnet', () => {
    const onAccountReady = vi.fn();
    render(<KeypairGeneratorWidget network={'mainnet' as never} onAccountReady={onAccountReady} />);
    expect(screen.getByRole('alert').textContent).toMatch(/Testnet and Futurenet/);
    expect(screen.queryByText(PUBLIC_KEY)).toBeNull();
    expect(onAccountReady).not.toHaveBeenCalled();
  });
});
