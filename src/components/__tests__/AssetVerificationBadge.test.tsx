import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { STELLAR_KEYS } from '../../test-utils/stellar-mocks';
import { AssetVerificationBadge, clearAssetVerificationCache } from '../AssetVerificationBadge';

const ISSUER = STELLAR_KEYS.testnet.issuer;
const OTHER_ISSUER = STELLAR_KEYS.testnet.counterparty;
const HORIZON = 'https://horizon-testnet.stellar.org';

const goodToml = `
[[CURRENCIES]]
code = "USDC"
issuer = "${ISSUER}"
`;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface Routes {
  account?: Response | Error;
  toml?: Response | Error;
}

function createFetch({ account, toml }: Routes) {
  return vi.fn((url: string) => {
    const route = url.includes('/accounts/') ? account : toml;
    if (route === undefined) return Promise.reject(new Error(`unexpected request: ${url}`));
    if (route instanceof Error) return Promise.reject(route);
    return Promise.resolve(route.clone());
  });
}

const verifiedRoutes: Routes = {
  account: jsonResponse(200, { home_domain: 'circle.com' }),
  toml: new Response(goodToml, { status: 200 }),
};

beforeEach(() => {
  clearAssetVerificationCache();
});

afterEach(() => {
  cleanup();
});

describe('AssetVerificationBadge', () => {
  it('shows Verified only when home_domain and stellar.toml agree', async () => {
    const fetchFn = createFetch(verifiedRoutes);
    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(screen.getByRole('status').textContent).toMatch(/Checking/);
    expect(await screen.findByText('Verified (circle.com)')).toBeTruthy();
    expect(fetchFn.mock.calls.map((call) => call[0])).toEqual([
      `${HORIZON}/accounts/${ISSUER}`,
      'https://circle.com/.well-known/stellar.toml',
    ]);
  });

  it('is Unverified when the toml lists the code under a different issuer', async () => {
    const toml = `[[CURRENCIES]]\ncode = "USDC"\nissuer = "${OTHER_ISSUER}"\n`;
    const fetchFn = createFetch({ ...verifiedRoutes, toml: new Response(toml, { status: 200 }) });
    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(await screen.findByText('Unverified')).toBeTruthy();
  });

  it('is Unverified when the toml does not list the asset at all', async () => {
    const fetchFn = createFetch({ ...verifiedRoutes, toml: new Response('', { status: 200 }) });
    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(await screen.findByText('Unverified')).toBeTruthy();
  });

  it('is Unverified without fetching the toml when home_domain is unset', async () => {
    const fetchFn = createFetch({ account: jsonResponse(200, {}) });
    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    const badge = await screen.findByText('Unverified');
    expect(badge.closest('[role="status"]')?.getAttribute('title')).toMatch(/no home domain/i);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('is Unverified when the issuer account does not exist', async () => {
    const fetchFn = createFetch({ account: jsonResponse(404, {}) });
    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(await screen.findByText('Unverified')).toBeTruthy();
  });

  it.each(['localhost', 'evil.com/path', 'user@evil.com', '10.0.0.1', 'evil.com:8080'])(
    'never builds a URL from the unsafe home_domain %s',
    async (homeDomain) => {
      const fetchFn = createFetch({ account: jsonResponse(200, { home_domain: homeDomain }) });
      render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
      expect(await screen.findByText('Unverified')).toBeTruthy();
      expect(fetchFn).toHaveBeenCalledTimes(1);
    },
  );

  it('is Unverified when the toml request fails, and retries on the next mount', async () => {
    const fetchFn = createFetch({
      account: jsonResponse(200, { home_domain: 'circle.com' }),
      toml: new TypeError('Failed to fetch'),
    });
    const first = render(
      <AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />,
    );
    expect(await screen.findByText('Unverified')).toBeTruthy();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    first.unmount();

    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(await screen.findByText('Unverified')).toBeTruthy();
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it('is Unverified when the toml answers with an HTTP error', async () => {
    const fetchFn = createFetch({
      account: jsonResponse(200, { home_domain: 'circle.com' }),
      toml: new Response('missing', { status: 404 }),
    });
    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(await screen.findByText('Unverified')).toBeTruthy();
  });

  it('is Unverified when Horizon cannot be reached', async () => {
    const fetchFn = createFetch({ account: new TypeError('Failed to fetch') });
    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(await screen.findByText('Unverified')).toBeTruthy();
  });

  it('renders Native XLM without any request', () => {
    const fetchFn = createFetch({});
    render(<AssetVerificationBadge assetCode="XLM" fetchFn={fetchFn} />);
    expect(screen.getByText('Native XLM')).toBeTruthy();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('is Unverified without a request when a non-native asset has no valid issuer', () => {
    const fetchFn = createFetch({});
    const view = render(<AssetVerificationBadge assetCode="USDC" fetchFn={fetchFn} />);
    expect(screen.getByText('Unverified')).toBeTruthy();
    view.rerender(<AssetVerificationBadge assetCode="USDC" issuer="GNOTAKEY" fetchFn={fetchFn} />);
    expect(screen.getByText('Unverified')).toBeTruthy();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('shares one lookup between badges and serves later mounts from the cache', async () => {
    const fetchFn = createFetch(verifiedRoutes);
    render(
      <>
        <AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />
        <AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />
      </>,
    );
    await waitFor(() => expect(screen.getAllByText('Verified (circle.com)')).toHaveLength(2));
    expect(fetchFn).toHaveBeenCalledTimes(2);

    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(screen.getAllByText('Verified (circle.com)')).toHaveLength(3);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('keeps results for different networks apart', async () => {
    const fetchFn = createFetch(verifiedRoutes);
    render(
      <>
        <AssetVerificationBadge
          assetCode="USDC"
          issuer={ISSUER}
          network="testnet"
          fetchFn={fetchFn}
        />
        <AssetVerificationBadge
          assetCode="USDC"
          issuer={ISSUER}
          network="mainnet"
          fetchFn={fetchFn}
        />
      </>,
    );
    await waitFor(() => expect(screen.getAllByText('Verified (circle.com)')).toHaveLength(2));
    const urls = fetchFn.mock.calls.map((call) => call[0]);
    expect(urls).toContain(`${HORIZON}/accounts/${ISSUER}`);
    expect(urls).toContain(`https://horizon.stellar.org/accounts/${ISSUER}`);
  });

  it('uses a custom Horizon URL', async () => {
    const fetchFn = createFetch(verifiedRoutes);
    render(
      <AssetVerificationBadge
        assetCode="USDC"
        issuer={ISSUER}
        horizonUrl="https://horizon.example.test/"
        fetchFn={fetchFn}
      />,
    );
    await screen.findByText('Verified (circle.com)');
    expect(fetchFn.mock.calls[0]?.[0]).toBe(`https://horizon.example.test/accounts/${ISSUER}`);
  });

  it('re-checks when the asset changes', async () => {
    const fetchFn = createFetch(verifiedRoutes);
    const view = render(
      <AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />,
    );
    await screen.findByText('Verified (circle.com)');

    view.rerender(<AssetVerificationBadge assetCode="EURC" issuer={ISSUER} fetchFn={fetchFn} />);
    expect(screen.getByRole('status').textContent).toMatch(/Checking/);
    expect(await screen.findByText('Unverified')).toBeTruthy();
  });

  it('ignores a lookup that finishes after unmount', async () => {
    let resolveAccount: (response: Response) => void = () => {};
    const fetchFn = vi.fn((url: string) =>
      url.includes('/accounts/')
        ? new Promise<Response>((resolve) => {
            resolveAccount = resolve;
          })
        : Promise.resolve(new Response(goodToml, { status: 200 })),
    );
    const view = render(
      <AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />,
    );
    view.unmount();
    resolveAccount(jsonResponse(200, { home_domain: 'circle.com' }));
    await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));

    // The settled answer is cached for the next badge, with no state left on the old one.
    render(<AssetVerificationBadge assetCode="USDC" issuer={ISSUER} fetchFn={fetchFn} />);
    await waitFor(() => expect(screen.getByText('Verified (circle.com)')).toBeTruthy());
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('exposes the status to assistive technology and uses the className', async () => {
    const fetchFn = createFetch(verifiedRoutes);
    render(
      <AssetVerificationBadge
        assetCode="USDC"
        issuer={ISSUER}
        fetchFn={fetchFn}
        className="custom"
      />,
    );
    const status = screen.getByRole('status');
    expect(status.className).toContain('custom');
    await screen.findByText('Verified (circle.com)');
    expect(screen.getByRole('status').getAttribute('title')).toContain('circle.com');
  });
});
