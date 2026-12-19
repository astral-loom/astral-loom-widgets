import React, { useEffect, useId, useRef, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { CopyButton, EmptyState, Skeleton } from '../primitives';
import './FederationLookup.css';

export type FederationMemoType = 'text' | 'id' | 'hash';

export interface FederationLookupResult {
  /** Federation address echoed by the server, when it sends one */
  stellar_address?: string;
  /** Resolved Stellar account ID (validated Ed25519 public key) */
  account_id: string;
  /** Memo type the destination requires, when one is required */
  memo_type?: FederationMemoType;
  /** Memo value the destination requires, when one is required */
  memo?: string;
}

export type FederationResolver = (
  address: string,
  signal: AbortSignal,
) => Promise<FederationLookupResult>;

export interface FederationLookupProps {
  /** Address to show and resolve on mount */
  initialAddress?: string;
  /**
   * Custom lookup function. Defaults to reading `FEDERATION_SERVER` from
   * `https://<domain>/.well-known/stellar.toml` and querying it per SEP-0002.
   */
  resolver?: FederationResolver;
  /** Called with the validated result after a successful lookup */
  onSelect?: (result: FederationLookupResult) => void;
  /** Optional extra CSS class */
  className?: string;
}

export interface ParsedFederationAddress {
  name: string;
  domain: string;
  address: string;
}

const MEMO_TYPES: readonly string[] = ['text', 'id', 'hash'];
const MAX_MEMO_ID = 18446744073709551615n;
const INVALID_ADDRESS_MESSAGE = 'Enter a federation address like alice*domain.com.';

/**
 * Parses a `name*domain` federation address. Returns null for anything that
 * is not safe to turn into an HTTPS `stellar.toml` request.
 */
export function parseFederationAddress(value: string): ParsedFederationAddress | null {
  const parts = value.trim().split('*');
  if (parts.length !== 2) return null;

  const name = parts[0] ?? '';
  const domain = (parts[1] ?? '').toLowerCase();
  if (!name || /[\s/?#]/.test(name)) return null;
  if (domain.length > 253 || !domain.includes('.')) return null;

  const labels = domain.split('.');
  const labelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (labels.some((label) => !labelPattern.test(label))) return null;
  if (!/^[a-z]{2,}$/.test(labels[labels.length - 1] ?? '')) return null;

  return { name, domain, address: `${name}*${domain}` };
}

function memoError(memoType: FederationMemoType, memo: string): string | null {
  if (memoType === 'text') {
    return new TextEncoder().encode(memo).length > 28
      ? 'Federation server returned a text memo longer than 28 bytes.'
      : null;
  }
  if (memoType === 'id') {
    return /^\d+$/.test(memo) && BigInt(memo) <= MAX_MEMO_ID
      ? null
      : 'Federation server returned an invalid id memo.';
  }
  try {
    return atob(memo).length === 32
      ? null
      : 'Federation server returned a hash memo that is not 32 bytes.';
  } catch {
    return 'Federation server returned a hash memo that is not valid base64.';
  }
}

function normalizeResult(raw: unknown, requestedAddress: string): FederationLookupResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Federation server returned an invalid response.');
  }
  const record = raw as Record<string, unknown>;

  const accountId = record['account_id'];
  if (typeof accountId !== 'string' || !StrKey.isValidEd25519PublicKey(accountId)) {
    throw new Error('Federation server returned an invalid account_id.');
  }

  const result: FederationLookupResult = { account_id: accountId };

  const stellarAddress = record['stellar_address'];
  if (stellarAddress !== undefined && stellarAddress !== null) {
    if (
      typeof stellarAddress !== 'string' ||
      stellarAddress.toLowerCase() !== requestedAddress.toLowerCase()
    ) {
      throw new Error('Federation server answered for a different address.');
    }
    result.stellar_address = stellarAddress;
  }

  const memoType = record['memo_type'];
  const memo = record['memo'];
  const hasMemoType = memoType !== undefined && memoType !== null;
  const hasMemo = memo !== undefined && memo !== null;
  if (hasMemoType !== hasMemo) {
    throw new Error('Federation server returned incomplete memo details.');
  }
  if (hasMemoType && hasMemo) {
    if (typeof memoType !== 'string' || !MEMO_TYPES.includes(memoType)) {
      throw new Error('Federation server returned an unsupported memo_type.');
    }
    const memoValue = typeof memo === 'number' && Number.isSafeInteger(memo) ? String(memo) : memo;
    if (typeof memoValue !== 'string' || memoValue.length === 0) {
      throw new Error('Federation server returned an invalid memo.');
    }
    const problem = memoError(memoType as FederationMemoType, memoValue);
    if (problem) throw new Error(problem);
    result.memo_type = memoType as FederationMemoType;
    result.memo = memoValue;
  }

  return result;
}

async function readErrorDetail(response: Response): Promise<string | null> {
  try {
    const payload: unknown = await response.json();
    if (payload && typeof payload === 'object') {
      const detail = (payload as Record<string, unknown>)['detail'];
      if (typeof detail === 'string' && detail.length > 0) return detail;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Default SEP-0002 resolver: fetches `stellar.toml` over HTTPS, reads
 * `FEDERATION_SERVER`, refuses non-HTTPS servers, then queries
 * `?type=name&q=<address>` and validates what comes back.
 */
export async function resolveFederationAddress(
  address: string,
  signal: AbortSignal,
): Promise<FederationLookupResult> {
  const parsed = parseFederationAddress(address);
  if (!parsed) throw new Error(INVALID_ADDRESS_MESSAGE);

  const tomlResponse = await fetch(`https://${parsed.domain}/.well-known/stellar.toml`, {
    signal,
    headers: { Accept: 'text/plain' },
  });
  if (!tomlResponse.ok) {
    throw new Error(
      `Could not load stellar.toml from ${parsed.domain} (HTTP ${tomlResponse.status}).`,
    );
  }

  const toml = await tomlResponse.text();
  const match = /^\s*FEDERATION_SERVER\s*=\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)')/m.exec(toml);
  const server = match?.[1] ?? match?.[2];
  if (!server) {
    throw new Error(`${parsed.domain} does not publish a FEDERATION_SERVER.`);
  }

  let federationUrl: URL;
  try {
    federationUrl = new URL(server);
  } catch {
    throw new Error(`${parsed.domain} publishes an invalid FEDERATION_SERVER URL.`);
  }
  if (federationUrl.protocol !== 'https:') {
    throw new Error('Refusing to use a non-HTTPS federation server.');
  }
  if (federationUrl.username || federationUrl.password) {
    throw new Error('Refusing to use a federation server URL with embedded credentials.');
  }
  federationUrl.searchParams.set('type', 'name');
  federationUrl.searchParams.set('q', parsed.address);

  const response = await fetch(federationUrl.toString(), {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new Error(detail ?? `Federation lookup failed (HTTP ${response.status}).`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Federation server returned invalid JSON.');
  }
  return normalizeResult(payload, parsed.address);
}

/**
 * Resolves a SEP-0002 federation address (`alice*domain.com`) and shows the
 * account ID plus any required destination memo before funds are sent.
 */
export function FederationLookup({
  initialAddress = '',
  resolver,
  onSelect,
  className = '',
}: FederationLookupProps): React.ReactElement {
  const [address, setAddress] = useState(initialAddress);
  const [result, setResult] = useState<FederationLookupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const inputId = useId();
  const controllerRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const lookup = async (rawAddress: string): Promise<void> => {
    const parsed = parseFederationAddress(rawAddress);
    if (!parsed) {
      setResult(null);
      setError(INVALID_ADDRESS_MESSAGE);
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = ++requestRef.current;
    const isStale = () => requestId !== requestRef.current || controller.signal.aborted;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const resolved = await (resolver ?? resolveFederationAddress)(
        parsed.address,
        controller.signal,
      );
      if (isStale()) return;
      const checked = normalizeResult(resolved, parsed.address);
      setResult(checked);
      onSelectRef.current?.(checked);
    } catch (err: unknown) {
      if (isStale()) return;
      setError(err instanceof Error ? err.message : 'Federation lookup failed.');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (initialAddress.trim()) {
      void lookup(initialAddress);
    }
    return () => {
      requestRef.current += 1;
      controllerRef.current?.abort();
    };
    // Only the mount-time address is auto-resolved.
  }, []);

  const handleChange = (value: string) => {
    setAddress(value);
    requestRef.current += 1;
    controllerRef.current?.abort();
    setLoading(false);
    setResult(null);
    setError(null);
  };

  return (
    <form
      className={`loom-federation-lookup ${className}`.trim()}
      onSubmit={(event) => {
        event.preventDefault();
        void lookup(address);
      }}
      noValidate
    >
      <div className="loom-federation-header">
        <h3>Federation Lookup</h3>
      </div>

      <label className="loom-federation-label" htmlFor={inputId}>
        Stellar federation address
      </label>
      <div className="loom-federation-row">
        <input
          id={inputId}
          className="loom-federation-input"
          type="text"
          value={address}
          placeholder="alice*domain.com"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          onChange={(event) => handleChange(event.target.value)}
        />
        <button className="loom-federation-submit" type="submit" disabled={loading}>
          {loading ? 'Resolving...' : 'Resolve'}
        </button>
      </div>

      {loading && (
        <Skeleton
          as="p"
          label="Resolving federation address..."
          className="loom-federation-status"
        />
      )}

      {error && (
        <EmptyState variant="error" className="loom-federation-error">
          {error}
        </EmptyState>
      )}

      {result && (
        <div className="loom-federation-result" aria-live="polite">
          <span className="loom-federation-result-label">Resolved account</span>
          <div className="loom-federation-key-row">
            <code className="loom-federation-key">{result.account_id}</code>
            <CopyButton
              value={result.account_id}
              className="loom-federation-copy"
              ariaLabel="Copy resolved account ID"
            />
          </div>

          {result.memo_type && result.memo && (
            <div className="loom-federation-memo" role="note" aria-label="Required memo">
              <span className="loom-federation-memo-badge">Memo required: {result.memo_type}</span>
              <div className="loom-federation-key-row">
                <code className="loom-federation-key">{result.memo}</code>
                <CopyButton
                  value={result.memo}
                  className="loom-federation-copy"
                  ariaLabel="Copy required memo"
                />
              </div>
              <p className="loom-federation-memo-warning">
                Include this memo with your payment. Without it the deposit may be lost.
              </p>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
