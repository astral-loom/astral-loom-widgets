import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import {
  FederationLookup,
  parseFederationAddress,
  resolveFederationAddress,
  type FederationLookupResult,
} from '../FederationLookup';

const accountId = Keypair.random().publicKey();
const otherAccountId = Keypair.random().publicKey();
const signal = () => new AbortController().signal;

function tomlResponse(body: string, ok = true, status = 200) {
  return { ok, status, text: async () => body, json: async () => ({}) };
}

function jsonResponse(payload: unknown, ok = true, status = 200) {
  return { ok, status, text: async () => '', json: async () => payload };
}

function stubFetch(...responses: unknown[]) {
  const fetchMock = vi.fn();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const federationToml = 'FEDERATION_SERVER="https://fed.domain.com/federation"\n';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('parseFederationAddress', () => {
  it('accepts name*domain and lowercases the domain', () => {
    expect(parseFederationAddress('  Alice*Domain.COM ')).toEqual({
      name: 'Alice',
      domain: 'domain.com',
      address: 'Alice*domain.com',
    });
    expect(parseFederationAddress('bob+tag*sub.domain.co.uk')?.address).toBe(
      'bob+tag*sub.domain.co.uk',
    );
  });

  it.each([
    '',
    'alice',
    'alice*',
    '*domain.com',
    'alice*domain',
    'alice*domain.c',
    'alice*domain.123',
    'alice smith*domain.com',
    'alice*domain .com',
    'alice*domain..com',
    'alice*-domain.com',
    'alice*domain-.com',
    'alice*domain.com/path',
    'alice/bob*domain.com',
    'alice*bob*domain.com',
    `alice*${'a'.repeat(250)}.com`,
  ])('rejects %j', (value) => {
    expect(parseFederationAddress(value)).toBeNull();
  });
});

describe('resolveFederationAddress', () => {
  it('reads stellar.toml then queries the federation server with type and q', async () => {
    const fetchMock = stubFetch(
      tomlResponse('FEDERATION_SERVER = "https://fed.domain.com/federation?src=toml"\n'),
      jsonResponse({
        stellar_address: 'alice*domain.com',
        account_id: accountId,
        memo_type: 'id',
        memo: '12345',
      }),
    );

    const result = await resolveFederationAddress('alice*Domain.com', signal());

    expect(result).toEqual({
      stellar_address: 'alice*domain.com',
      account_id: accountId,
      memo_type: 'id',
      memo: '12345',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://domain.com/.well-known/stellar.toml');
    const federationUrl = new URL(fetchMock.mock.calls[1]?.[0] as string);
    expect(federationUrl.origin + federationUrl.pathname).toBe('https://fed.domain.com/federation');
    expect(federationUrl.searchParams.get('src')).toBe('toml');
    expect(federationUrl.searchParams.get('type')).toBe('name');
    expect(federationUrl.searchParams.get('q')).toBe('alice*domain.com');
  });

  it('accepts a single-quoted FEDERATION_SERVER and a numeric id memo', async () => {
    stubFetch(
      tomlResponse("FEDERATION_SERVER='https://fed.domain.com/federation'\n"),
      jsonResponse({ account_id: accountId, memo_type: 'id', memo: 987 }),
    );
    await expect(resolveFederationAddress('alice*domain.com', signal())).resolves.toEqual({
      account_id: accountId,
      memo_type: 'id',
      memo: '987',
    });
  });

  it('accepts text and hash memos that fit Stellar limits', async () => {
    const hashMemo = btoa(String.fromCharCode(...new Uint8Array(32)));
    stubFetch(
      tomlResponse(federationToml),
      jsonResponse({ account_id: accountId, memo_type: 'text', memo: 'invoice 42' }),
      tomlResponse(federationToml),
      jsonResponse({ account_id: accountId, memo_type: 'hash', memo: hashMemo }),
    );
    await expect(resolveFederationAddress('alice*domain.com', signal())).resolves.toMatchObject({
      memo_type: 'text',
      memo: 'invoice 42',
    });
    await expect(resolveFederationAddress('alice*domain.com', signal())).resolves.toMatchObject({
      memo_type: 'hash',
      memo: hashMemo,
    });
  });

  it('rejects a bad address before any network request', async () => {
    const fetchMock = stubFetch();
    await expect(resolveFederationAddress('not-an-address', signal())).rejects.toThrow(
      'alice*domain.com',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a missing stellar.toml and a missing FEDERATION_SERVER', async () => {
    stubFetch(tomlResponse('', false, 404));
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(
      'Could not load stellar.toml from domain.com (HTTP 404)',
    );

    stubFetch(tomlResponse('ACCOUNTS=["' + accountId + '"]\n'));
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(
      'does not publish a FEDERATION_SERVER',
    );
  });

  it.each([
    ['http://fed.domain.com/federation', 'non-HTTPS'],
    ['https://user:pass@fed.domain.com/federation', 'embedded credentials'],
    ['not a url', 'invalid FEDERATION_SERVER URL'],
  ])('refuses FEDERATION_SERVER %s', async (server, message) => {
    const fetchMock = stubFetch(tomlResponse(`FEDERATION_SERVER="${server}"\n`));
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(message);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('surfaces the federation server error detail when present', async () => {
    stubFetch(
      tomlResponse(federationToml),
      jsonResponse({ detail: 'Account not found' }, false, 404),
    );
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(
      'Account not found',
    );
  });

  it('falls back to the HTTP status when the error body has no detail', async () => {
    stubFetch(tomlResponse(federationToml), jsonResponse({}, false, 500));
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(
      'Federation lookup failed (HTTP 500)',
    );

    stubFetch(tomlResponse(federationToml), {
      ok: false,
      status: 502,
      text: async () => '',
      json: async () => {
        throw new Error('not json');
      },
    });
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(
      'Federation lookup failed (HTTP 502)',
    );
  });

  it('rejects invalid JSON and non-object payloads', async () => {
    stubFetch(tomlResponse(federationToml), {
      ok: true,
      status: 200,
      text: async () => '',
      json: async () => {
        throw new Error('not json');
      },
    });
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(
      'invalid JSON',
    );

    stubFetch(tomlResponse(federationToml), jsonResponse('nope'));
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(
      'invalid response',
    );
  });

  it.each([
    [{ account_id: 'GINVALID' }, 'invalid account_id'],
    [{ memo_type: 'id', memo: '1' }, 'invalid account_id'],
    [{ stellar_address: 'mallory*domain.com', account_id: accountId }, 'different address'],
    [{ stellar_address: 42, account_id: accountId }, 'different address'],
    [{ account_id: accountId, memo_type: 'id' }, 'incomplete memo'],
    [{ account_id: accountId, memo: '123' }, 'incomplete memo'],
    [{ account_id: accountId, memo_type: 'return', memo: '123' }, 'unsupported memo_type'],
    [{ account_id: accountId, memo_type: 'text', memo: '' }, 'invalid memo'],
    [{ account_id: accountId, memo_type: 'text', memo: true }, 'invalid memo'],
    [{ account_id: accountId, memo_type: 'text', memo: 'x'.repeat(29) }, 'longer than 28 bytes'],
    [{ account_id: accountId, memo_type: 'text', memo: 'é'.repeat(15) }, 'longer than 28 bytes'],
    [{ account_id: accountId, memo_type: 'id', memo: '12a' }, 'invalid id memo'],
    [{ account_id: accountId, memo_type: 'id', memo: '18446744073709551616' }, 'invalid id memo'],
    [{ account_id: accountId, memo_type: 'hash', memo: 'aGVsbG8=' }, 'not 32 bytes'],
    [{ account_id: accountId, memo_type: 'hash', memo: '!!!' }, 'not valid base64'],
  ])('rejects payload %j', async (payload, message) => {
    stubFetch(tomlResponse(federationToml), jsonResponse(payload));
    await expect(resolveFederationAddress('alice*domain.com', signal())).rejects.toThrow(message);
  });
});

describe('FederationLookup', () => {
  it('shows the resolved account and required memo, then calls onSelect', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const onSelect = vi.fn();
    const resolver = vi.fn(async (): Promise<FederationLookupResult> => ({
      stellar_address: 'alice*domain.com',
      account_id: accountId,
      memo_type: 'id',
      memo: '12345',
    }));

    render(<FederationLookup resolver={resolver} onSelect={onSelect} className="extra" />);
    fireEvent.change(screen.getByLabelText('Stellar federation address'), {
      target: { value: 'alice*domain.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));

    expect(await screen.findByText(accountId)).toBeTruthy();
    expect(screen.getByText('Memo required: id')).toBeTruthy();
    expect(screen.getByText('12345')).toBeTruthy();
    expect(screen.getByText(/deposit may be lost/)).toBeTruthy();
    expect(onSelect).toHaveBeenCalledWith({
      stellar_address: 'alice*domain.com',
      account_id: accountId,
      memo_type: 'id',
      memo: '12345',
    });
    expect(document.querySelector('.loom-federation-lookup.extra')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Copy resolved account ID' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(accountId));
    fireEvent.click(screen.getByRole('button', { name: 'Copy required memo' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('12345'));
  });

  it('resolves initialAddress on mount and shows no memo box without a memo', async () => {
    const resolver = vi.fn(async (): Promise<FederationLookupResult> => ({
      account_id: accountId,
    }));
    render(<FederationLookup initialAddress="alice*domain.com" resolver={resolver} />);

    expect(await screen.findByText(accountId)).toBeTruthy();
    expect(resolver).toHaveBeenCalledWith('alice*domain.com', expect.any(AbortSignal));
    expect(screen.queryByText(/Memo required/)).toBeNull();
  });

  it('validates syntax before calling the resolver', async () => {
    const resolver = vi.fn();
    render(<FederationLookup resolver={resolver} />);

    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    expect((await screen.findByRole('alert')).textContent).toContain('alice*domain.com');

    fireEvent.change(screen.getByLabelText('Stellar federation address'), {
      target: { value: 'alice@domain.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    expect((await screen.findByRole('alert')).textContent).toContain('alice*domain.com');
    expect(resolver).not.toHaveBeenCalled();
  });

  it('shows an alert for an invalid initialAddress without calling the resolver', async () => {
    const resolver = vi.fn();
    render(<FederationLookup initialAddress="alice" resolver={resolver} />);
    expect((await screen.findByRole('alert')).textContent).toContain('alice*domain.com');
    expect(resolver).not.toHaveBeenCalled();
  });

  it('rejects an invalid account_id from a custom resolver', async () => {
    const onSelect = vi.fn();
    const resolver = vi.fn(async () => ({ account_id: 'GINVALID' }));
    render(
      <FederationLookup
        initialAddress="alice*domain.com"
        resolver={resolver}
        onSelect={onSelect}
      />,
    );
    expect((await screen.findByRole('alert')).textContent).toContain('invalid account_id');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('shows resolver errors in an alert, including non-Error rejections', async () => {
    const resolver = vi
      .fn()
      .mockRejectedValueOnce(new Error('Account not found'))
      .mockRejectedValueOnce('boom');
    render(<FederationLookup initialAddress="alice*domain.com" resolver={resolver} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Account not found');

    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Federation lookup failed.');
  });

  it('aborts a stale lookup when the address changes and ignores its late result', async () => {
    let resolveFirst!: (value: FederationLookupResult) => void;
    const signals: AbortSignal[] = [];
    const resolver = vi.fn((address: string, abortSignal: AbortSignal) => {
      signals.push(abortSignal);
      if (address.startsWith('alice')) {
        return new Promise<FederationLookupResult>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve({ account_id: otherAccountId });
    });
    const onSelect = vi.fn();

    render(<FederationLookup resolver={resolver} onSelect={onSelect} />);
    const input = screen.getByLabelText('Stellar federation address');
    fireEvent.change(input, { target: { value: 'alice*domain.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    expect(screen.getByRole('status').textContent).toContain('Resolving federation address');

    fireEvent.change(input, { target: { value: 'bob*domain.com' } });
    expect(signals[0]?.aborted).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    expect(await screen.findByText(otherAccountId)).toBeTruthy();

    await act(async () => {
      resolveFirst({ account_id: accountId });
    });
    expect(screen.queryByText(accountId)).toBeNull();
    expect(screen.getByText(otherAccountId)).toBeTruthy();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith({ account_id: otherAccountId });
  });

  it('clears the previous result when the address is edited', async () => {
    const resolver = vi.fn(async (): Promise<FederationLookupResult> => ({
      account_id: accountId,
    }));
    render(<FederationLookup initialAddress="alice*domain.com" resolver={resolver} />);
    expect(await screen.findByText(accountId)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Stellar federation address'), {
      target: { value: 'alice*other.com' },
    });
    expect(screen.queryByText(accountId)).toBeNull();
  });

  it('aborts the in-flight lookup on unmount', () => {
    let seenSignal: AbortSignal | undefined;
    const resolver = vi.fn((_address: string, abortSignal: AbortSignal) => {
      seenSignal = abortSignal;
      return new Promise<FederationLookupResult>(() => {});
    });
    const { unmount } = render(
      <FederationLookup initialAddress="alice*domain.com" resolver={resolver} />,
    );
    expect(seenSignal?.aborted).toBe(false);
    unmount();
    expect(seenSignal?.aborted).toBe(true);
  });
});
