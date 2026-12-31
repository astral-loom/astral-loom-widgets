import React, { useEffect, useRef, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import type { NetworkName } from '../network';
import { hasCurrency, parseCurrencies } from '../utils/stellarToml';
import './AssetVerificationBadge.css';

export type AssetVerificationFetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface AssetVerificationBadgeProps {
  /** The asset code, for example `USDC`. `XLM` with no issuer is the native asset. */
  assetCode: string;
  /** The issuer's public key. Omit for native XLM. */
  issuer?: string;
  /** The network to query (default `testnet`) */
  network?: NetworkName;
  /** Optional custom Horizon URL, overrides the network preset */
  horizonUrl?: string;
  /** Replaces the global `fetch`, for tests, proxies or custom headers */
  fetchFn?: AssetVerificationFetch;
  /** Optional extra CSS class */
  className?: string;
}

export type UnverifiedReason =
  | 'invalid-issuer'
  | 'account-not-found'
  | 'no-home-domain'
  | 'invalid-home-domain'
  | 'toml-unavailable'
  | 'currency-not-listed'
  | 'lookup-failed';

export type AssetVerificationResult =
  { status: 'verified'; domain: string } | { status: 'unverified'; reason: UnverifiedReason };

interface Outcome {
  result: AssetVerificationResult;
  /** Definitive answers are cached. Network failures are retried on the next mount. */
  cacheable: boolean;
}

interface LookupParams {
  assetCode: string;
  issuer: string;
  base: string;
  fetchFn: AssetVerificationFetch;
}

const HORIZON_URLS: Record<string, string> = {
  testnet: 'https://horizon-testnet.stellar.org',
  mainnet: 'https://horizon.stellar.org',
  futurenet: 'https://horizon-futurenet.stellar.org',
};

const REQUEST_TIMEOUT_MS = 8000;
const MAX_TOML_CHARS = 512 * 1024;
/**
 * A plain lowercase hostname: no scheme, port, path, credentials or IP literal. Checked with
 * character loops instead of a regular expression so untrusted input cannot make it slow.
 */
function isValidHostname(domain: string): boolean {
  if (domain.length === 0 || domain.length > 253) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (label.length === 0 || label.length > 63) return false;
    if (label.startsWith('-') || label.endsWith('-')) return false;
    for (let index = 0; index < label.length; index++) {
      const code = label.charCodeAt(index);
      const allowed = (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || code === 45;
      if (!allowed) return false;
    }
  }
  const tld = labels[labels.length - 1] ?? '';
  if (tld.length < 2) return false;
  for (let index = 0; index < tld.length; index++) {
    const code = tld.charCodeAt(index);
    if (code < 97 || code > 122) return false;
  }
  return true;
}

function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end--;
  return value.slice(0, end);
}

const REASON_TEXT: Record<UnverifiedReason, string> = {
  'invalid-issuer': 'No valid issuer was given for this asset.',
  'account-not-found': 'The issuer account was not found on this network.',
  'no-home-domain': 'The issuer account has no home domain set.',
  'invalid-home-domain': 'The issuer home domain is not a valid domain name.',
  'toml-unavailable': 'The home domain stellar.toml could not be loaded.',
  'currency-not-listed': 'The home domain stellar.toml does not list this asset and issuer.',
  'lookup-failed': 'The issuer account could not be loaded.',
};

const cache = new Map<string, AssetVerificationResult>();
const inflight = new Map<string, Promise<AssetVerificationResult>>();

/** Empties the in-memory verification cache and forgets in-flight lookups. */
export function clearAssetVerificationCache(): void {
  cache.clear();
  inflight.clear();
}

function defaultFetch(input: string, init?: RequestInit): Promise<Response> {
  return fetch(input, init);
}

function resolveBase(network: string, horizonUrl?: string): string {
  const url = horizonUrl?.trim() || HORIZON_URLS[network] || HORIZON_URLS.testnet || '';
  return trimTrailingSlashes(url);
}

async function fetchText(
  fetchFn: AssetVerificationFetch,
  url: string,
  init: RequestInit,
): Promise<{ status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchFn(url, { ...init, signal: controller.signal });
    return { status: response.status, text: await response.text() };
  } finally {
    clearTimeout(timer);
  }
}

function settled(reason: UnverifiedReason): Outcome {
  return { result: { status: 'unverified', reason }, cacheable: true };
}

function transient(reason: UnverifiedReason): Outcome {
  return { result: { status: 'unverified', reason }, cacheable: false };
}

function isSuccess(status: number): boolean {
  return status >= 200 && status < 300;
}

/** The on-chain home_domain AND the off-chain stellar.toml must agree before it is Verified. */
async function lookup({ assetCode, issuer, base, fetchFn }: LookupParams): Promise<Outcome> {
  let account: { status: number; text: string };
  try {
    account = await fetchText(fetchFn, `${base}/accounts/${issuer}`, {
      headers: { Accept: 'application/json' },
    });
  } catch {
    return transient('lookup-failed');
  }
  if (account.status === 404) return settled('account-not-found');
  if (!isSuccess(account.status)) return transient('lookup-failed');

  let homeDomain: unknown;
  try {
    homeDomain = (JSON.parse(account.text) as { home_domain?: unknown }).home_domain;
  } catch {
    return transient('lookup-failed');
  }
  if (typeof homeDomain !== 'string' || homeDomain.trim() === '') {
    return settled('no-home-domain');
  }

  // The home domain is untrusted chain data: only a bare hostname may reach a URL.
  const domain = homeDomain.trim().toLowerCase();
  if (!isValidHostname(domain)) return settled('invalid-home-domain');

  let toml: { status: number; text: string };
  try {
    toml = await fetchText(fetchFn, `https://${domain}/.well-known/stellar.toml`, {
      redirect: 'error',
    });
  } catch {
    return transient('toml-unavailable');
  }
  if (!isSuccess(toml.status) || toml.text.length > MAX_TOML_CHARS) {
    return transient('toml-unavailable');
  }

  if (!hasCurrency(parseCurrencies(toml.text), assetCode, issuer)) {
    return settled('currency-not-listed');
  }
  return { result: { status: 'verified', domain }, cacheable: true };
}

function verify(key: string, params: LookupParams): Promise<AssetVerificationResult> {
  const existing = inflight.get(key);
  if (existing) return existing;
  const promise: Promise<AssetVerificationResult> = lookup(params)
    .then((outcome) => {
      if (outcome.cacheable) cache.set(key, outcome.result);
      return outcome.result;
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

interface SettledState {
  key: string;
  result: AssetVerificationResult;
}

/**
 * A pill that says whether an asset's issuer is who it claims to be: the issuer account's
 * on-chain `home_domain` must point at a `stellar.toml` that lists this code and issuer.
 * Results are cached by `network:code:issuer`, and identical lookups share one request.
 */
export function AssetVerificationBadge({
  assetCode,
  issuer,
  network = 'testnet',
  horizonUrl,
  fetchFn,
  className = '',
}: AssetVerificationBadgeProps): React.ReactElement {
  const code = assetCode.trim();
  const issuerKey = issuer?.trim() ?? '';
  const networkName = String(network);
  const base = resolveBase(networkName, horizonUrl);
  const isNative = code.toUpperCase() === 'XLM' && issuerKey === '';
  const lookupKey =
    !isNative && issuerKey !== '' && StrKey.isValidEd25519PublicKey(issuerKey)
      ? `${networkName}:${code}:${issuerKey}`
      : null;

  const fetchRef = useRef(fetchFn);
  useEffect(() => {
    fetchRef.current = fetchFn;
  }, [fetchFn]);

  const [fetched, setFetched] = useState<SettledState | null>(null);

  useEffect(() => {
    if (lookupKey === null || cache.has(lookupKey)) return undefined;
    let cancelled = false;
    void verify(lookupKey, {
      assetCode: code,
      issuer: issuerKey,
      base,
      fetchFn: fetchRef.current ?? defaultFetch,
    }).then((result) => {
      if (!cancelled) setFetched({ key: lookupKey, result });
    });
    return () => {
      cancelled = true;
    };
  }, [lookupKey, code, issuerKey, base]);

  const rootClass = `loom-asset-verification-badge ${className}`.trim();

  if (isNative) {
    return (
      <span
        className={`${rootClass} loom-asset-verification-badge--native`}
        title="Native Stellar asset"
      >
        <span className="loom-asset-verification-badge-icon" aria-hidden="true">
          {'\u2605'}
        </span>
        <span>Native XLM</span>
      </span>
    );
  }

  let result: AssetVerificationResult | undefined;
  if (lookupKey === null) {
    result = { status: 'unverified', reason: 'invalid-issuer' };
  } else {
    result = cache.get(lookupKey) ?? (fetched?.key === lookupKey ? fetched.result : undefined);
  }

  if (result === undefined) {
    return (
      <span
        className={`${rootClass} loom-asset-verification-badge--checking`}
        role="status"
        aria-busy="true"
        title="Checking the issuer home domain"
      >
        <span className="loom-asset-verification-badge-icon" aria-hidden="true">
          {'\u2026'}
        </span>
        <span>Checking...</span>
      </span>
    );
  }

  if (result.status === 'verified') {
    return (
      <span
        className={`${rootClass} loom-asset-verification-badge--verified`}
        role="status"
        title={`The home domain ${result.domain} lists ${code} issued by ${issuerKey}`}
      >
        <span className="loom-asset-verification-badge-icon" aria-hidden="true">
          {'\u2713'}
        </span>
        <span>{`Verified (${result.domain})`}</span>
      </span>
    );
  }

  return (
    <span
      className={`${rootClass} loom-asset-verification-badge--unverified`}
      role="status"
      title={REASON_TEXT[result.reason]}
    >
      <span className="loom-asset-verification-badge-icon" aria-hidden="true">
        {'!'}
      </span>
      <span>Unverified</span>
    </span>
  );
}
