import { FeeBumpTransaction, Networks, StrKey, TransactionBuilder } from '@stellar/stellar-sdk';
import { isPositiveStellarAmount } from './format';

const SCHEME = 'web+stellar:';
const MAX_MESSAGE_LENGTH = 300;
const MAX_MEMO_TEXT_BYTES = 28;
const MEMO_TYPES = ['MEMO_TEXT', 'MEMO_ID', 'MEMO_HASH', 'MEMO_RETURN'];
const DOMAIN_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const ASSET_CODE_PATTERN = /^[A-Za-z0-9]{1,12}$/;
const UINT64_MAX = 2n ** 64n - 1n;

export interface Sep7Common {
  /** True when the link carries both an `origin_domain` and a `signature`. */
  signed: boolean;
  signature?: string | undefined;
  originDomain?: string | undefined;
  message?: string | undefined;
  callback?: string | undefined;
  /** Network passphrase from the link. SEP-0007 defaults to the public network. */
  networkPassphrase: string;
}

export interface Sep7PayRequest extends Sep7Common {
  operation: 'pay';
  destination: string;
  amount?: string | undefined;
  assetCode: string;
  assetIssuer?: string | undefined;
  memo?: string | undefined;
  memoType?: string | undefined;
}

export interface Sep7TxRequest extends Sep7Common {
  operation: 'tx';
  xdr: string;
  source: string;
  /** Total fee in stroops, as a decimal string. */
  fee: string;
  feeBump: boolean;
  operationCount: number;
  operationTypes: string[];
  timeBounds?: { minTime: string; maxTime: string } | undefined;
  replace?: string | undefined;
  pubkey?: string | undefined;
}

export type Sep7Request = Sep7PayRequest | Sep7TxRequest;

export type Sep7Result = { ok: true; request: Sep7Request } | { ok: false; error: string };

function fail(error: string): Sep7Result {
  return { ok: false, error };
}

function read(params: URLSearchParams, key: string): string | undefined {
  const value = params.get(key);
  if (value === null) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function isValidDestination(value: string): boolean {
  return StrKey.isValidEd25519PublicKey(value) || StrKey.isValidMed25519PublicKey(value);
}

function checkMemo(memo: string, memoType: string): string | null {
  if (!MEMO_TYPES.includes(memoType)) {
    return 'The memo type must be MEMO_TEXT, MEMO_ID, MEMO_HASH or MEMO_RETURN.';
  }
  if (memoType === 'MEMO_TEXT' && new TextEncoder().encode(memo).length > MAX_MEMO_TEXT_BYTES) {
    return 'The text memo is longer than 28 bytes.';
  }
  if (memoType === 'MEMO_ID' && !(/^\d{1,20}$/.test(memo) && BigInt(memo) <= UINT64_MAX)) {
    return 'The ID memo is not a valid unsigned 64-bit number.';
  }
  return null;
}

function parseCommon(params: URLSearchParams): Sep7Common | { error: string } {
  const originDomain = read(params, 'origin_domain');
  if (originDomain !== undefined && !DOMAIN_PATTERN.test(originDomain)) {
    return { error: 'The origin_domain is not a valid domain name.' };
  }
  const signature = read(params, 'signature');
  return {
    signed: signature !== undefined && originDomain !== undefined,
    signature,
    originDomain,
    message: read(params, 'msg')?.slice(0, MAX_MESSAGE_LENGTH),
    callback: read(params, 'callback'),
    networkPassphrase: read(params, 'network_passphrase') ?? Networks.PUBLIC,
  };
}

function parsePay(params: URLSearchParams, common: Sep7Common): Sep7Result {
  const destination = read(params, 'destination');
  if (destination === undefined) return fail('The link has no destination account.');
  if (!isValidDestination(destination)) {
    return fail('The destination is not a valid Stellar account address.');
  }

  const amount = read(params, 'amount');
  if (amount !== undefined && !isPositiveStellarAmount(amount)) {
    return fail('The amount is not a valid positive Stellar amount.');
  }

  const rawCode = read(params, 'asset_code');
  const assetIssuer = read(params, 'asset_issuer');
  const assetCode = rawCode ?? 'XLM';
  const isNative = assetCode.toUpperCase() === 'XLM' && assetIssuer === undefined;
  if (!isNative) {
    if (!ASSET_CODE_PATTERN.test(assetCode)) return fail('The asset code is not valid.');
    if (assetIssuer === undefined || !StrKey.isValidEd25519PublicKey(assetIssuer)) {
      return fail('The asset issuer is missing or is not a valid account address.');
    }
  }

  const memo = read(params, 'memo');
  const memoType = memo === undefined ? undefined : (read(params, 'memo_type') ?? 'MEMO_TEXT');
  if (memo !== undefined && memoType !== undefined) {
    const memoError = checkMemo(memo, memoType);
    if (memoError) return fail(memoError);
  }

  return {
    ok: true,
    request: {
      ...common,
      operation: 'pay',
      destination,
      amount,
      assetCode,
      assetIssuer,
      memo,
      memoType,
    },
  };
}

function parseTx(params: URLSearchParams, common: Sep7Common): Sep7Result {
  // A raw "+" in a query string decodes to a space, but base64 XDR uses "+".
  const xdr = read(params, 'xdr')?.replace(/ /g, '+');
  if (xdr === undefined) return fail('The link has no transaction XDR to review.');

  let decoded: ReturnType<typeof TransactionBuilder.fromXDR>;
  try {
    decoded = TransactionBuilder.fromXDR(xdr, common.networkPassphrase);
  } catch {
    return fail('The transaction XDR could not be decoded.');
  }

  const feeBump = decoded instanceof FeeBumpTransaction;
  const inner = decoded instanceof FeeBumpTransaction ? decoded.innerTransaction : decoded;
  const source = decoded instanceof FeeBumpTransaction ? decoded.feeSource : decoded.source;
  const bounds = inner.timeBounds;

  return {
    ok: true,
    request: {
      ...common,
      operation: 'tx',
      xdr,
      source,
      fee: String(decoded.fee),
      feeBump,
      operationCount: inner.operations.length,
      operationTypes: inner.operations.map((operation) => String(operation.type)),
      timeBounds: bounds
        ? { minTime: String(bounds.minTime), maxTime: String(bounds.maxTime) }
        : undefined,
      replace: read(params, 'replace'),
      pubkey: read(params, 'pubkey'),
    },
  };
}

/**
 * Decodes a SEP-0007 `web+stellar:pay` or `web+stellar:tx` link without acting on it.
 * Never throws; malformed input comes back as `{ ok: false, error }`.
 */
export function parseSep7Uri(uri: string): Sep7Result {
  const trimmed = typeof uri === 'string' ? uri.trim() : '';
  if (!trimmed.toLowerCase().startsWith(SCHEME)) {
    return fail('This is not a web+stellar: (SEP-0007) link.');
  }
  const rest = trimmed.slice(SCHEME.length);
  const queryStart = rest.indexOf('?');
  const operation = (queryStart === -1 ? rest : rest.slice(0, queryStart)).toLowerCase();
  const params = new URLSearchParams(queryStart === -1 ? '' : rest.slice(queryStart + 1));

  if (operation !== 'pay' && operation !== 'tx') {
    return fail('Only web+stellar:pay and web+stellar:tx links are supported.');
  }

  const common = parseCommon(params);
  if ('error' in common) return fail(common.error);
  return operation === 'pay' ? parsePay(params, common) : parseTx(params, common);
}
