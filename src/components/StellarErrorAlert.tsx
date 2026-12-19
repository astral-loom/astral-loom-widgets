import React, { useId, useMemo, useState } from 'react';
import './StellarErrorAlert.css';

/**
 * Broad bucket an error was classified into. Exposed on the rendered root as
 * `data-loom-error-category` so integrators can style or route on it.
 */
export type StellarErrorCategory = 'network' | 'classic' | 'soroban' | 'wallet' | 'unknown';

export interface StellarErrorAlertProps {
  /** Anything thrown by the Stellar SDK, Horizon, Soroban RPC, or a wallet. Never assumed to be an `Error`. */
  error: unknown;
  /** Shows a Retry button when provided. */
  onRetry?: () => void;
  /** Shows a Dismiss button when provided. */
  onDismiss?: () => void;
  /** Render the technical details disclosure expanded on first paint (default: `false`). */
  showTechnicalDetails?: boolean;
  /** Optional extra CSS class. */
  className?: string;
}

/**
 * The human-friendly explanation produced for a raw error. Exported so callers
 * can reuse the same copy outside of the alert (toasts, logs, tests).
 */
export interface StellarErrorExplanation {
  category: StellarErrorCategory;
  /** Short headline, e.g. "Insufficient funds". */
  title: string;
  /** One or two plain-English sentences explaining what happened. */
  message: string;
  /** What the user or developer should do next. */
  hint?: string | undefined;
  /** Machine-readable code when one could be recovered (`op_underfunded`, `HOST_ERROR_...`, etc). */
  code?: string | undefined;
  /** Raw text shown inside the collapsible technical details panel. */
  technical: string;
}

interface ClassicCopy {
  title: string;
  message: string;
  hint: string;
}

const CLASSIC_RESULT_CODES: Record<string, ClassicCopy> = {
  op_underfunded: {
    title: 'Insufficient funds',
    message: 'The source account does not hold enough of this asset to complete the payment.',
    hint: 'Fund the account, lower the amount, or pick a different asset and retry.',
  },
  op_no_trust: {
    title: 'Recipient cannot receive this asset',
    message:
      'The destination account has no trustline for this asset, so it cannot accept the payment.',
    hint: 'Ask the recipient to add a trustline for the asset, then retry.',
  },
  op_no_destination: {
    title: 'Destination account does not exist',
    message: 'The destination address has never been funded on this network.',
    hint: 'Double-check the address, or fund the account with the minimum reserve first.',
  },
  op_no_issuer: {
    title: 'Asset issuer not found',
    message: 'The asset issuer for this payment does not exist on the selected network.',
    hint: 'Verify the asset code and issuer, and confirm you are pointed at the right network.',
  },
  op_low_reserve: {
    title: 'Balance below the minimum reserve',
    message: 'This operation would drop the account below the minimum XLM reserve it must keep.',
    hint: 'Leave enough XLM for the reserve (and any trustlines), then retry.',
  },
  op_line_full: {
    title: 'Trustline limit reached',
    message: 'Receiving this amount would push the trustline past its configured limit.',
    hint: 'Raise the trustline limit or send a smaller amount.',
  },
  op_src_no_trust: {
    title: 'Source cannot send this asset',
    message: 'The source account does not hold a trustline for the asset it is trying to send.',
    hint: 'Add the trustline to the source account or choose an asset it already holds.',
  },
  op_not_authorized: {
    title: 'Asset not authorized',
    message: 'The issuer has not authorized this account to hold or transfer the asset.',
    hint: 'Contact the asset issuer to request authorization.',
  },
  op_src_not_authorized: {
    title: 'Asset not authorized',
    message: 'The source account is not authorized by the issuer to move this asset.',
    hint: 'Contact the asset issuer to request authorization.',
  },
  op_malformed: {
    title: 'Malformed operation',
    message: 'Horizon rejected the operation because it was not well formed.',
    hint: 'Check the arguments you are building the operation with (amounts, addresses, memos).',
  },
  op_sell_no_trust: {
    title: 'Missing trustline for the trade',
    message: 'The account cannot sell the asset because it has no trustline for it.',
    hint: 'Add the trustline for the asset you are selling.',
  },
  op_buy_no_trust: {
    title: 'Missing trustline for the trade',
    message: 'The account cannot buy the asset because it has no trustline for it.',
    hint: 'Add the trustline for the asset you are buying.',
  },
  tx_bad_seq: {
    title: 'Transaction sequence is out of date',
    message:
      'Another transaction from this account was already submitted, so this sequence number is stale.',
    hint: 'Reload the account sequence number, rebuild and re-sign the transaction, then retry.',
  },
  tx_insufficient_fee: {
    title: 'Network fee too low',
    message: 'The fee offered is below what the network currently requires for this transaction.',
    hint: 'Fetch the current fee stats from Horizon and raise the base fee.',
  },
  tx_insufficient_balance: {
    title: 'Insufficient balance to cover fees',
    message: 'The source account cannot pay the network fee for this transaction.',
    hint: 'Top up the source account with XLM and retry.',
  },
  tx_bad_auth: {
    title: 'Invalid transaction signature',
    message: 'The transaction signatures do not match the network passphrase or the signer set.',
    hint: 'Confirm the signing key and that the network passphrase matches the target network.',
  },
  tx_bad_auth_extra: {
    title: 'Unexpected signature',
    message: 'The transaction carries a signature Horizon did not expect.',
    hint: 'Sign with exactly the required signers for this account.',
  },
  tx_no_source_account: {
    title: 'Source account does not exist',
    message: 'The account paying for this transaction has not been created on this network.',
    hint: 'Fund the source account first, or point the transaction at an existing signer.',
  },
  tx_too_early: {
    title: 'Transaction is not valid yet',
    message: 'The transaction time bounds start in the future.',
    hint: 'Wait until the valid window opens, or rebuild the time bounds.',
  },
  tx_too_late: {
    title: 'Transaction expired',
    message: 'The transaction time bounds have already passed.',
    hint: 'Rebuild the transaction with fresh time bounds and submit again.',
  },
  tx_missing_operation: {
    title: 'Transaction has no operations',
    message: 'Horizon rejected an empty transaction.',
    hint: 'Add at least one operation before signing.',
  },
  tx_failed: {
    title: 'Transaction failed',
    message: 'The transaction was included in a ledger but one of its operations failed.',
    hint: 'Inspect the operation result codes in the technical details for the exact failure.',
  },
};

const HORIZON_OP_PREFIX = 'op_';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readString(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) return undefined;
  let candidate: unknown;
  try {
    candidate = value[key];
  } catch {
    // A throwing getter must never break error rendering.
    return undefined;
  }
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : undefined;
}

function deepGet(value: unknown, path: string[]): unknown {
  let cursor: unknown = value;
  for (const segment of path) {
    if (!isRecord(cursor)) return undefined;
    try {
      cursor = cursor[segment];
    } catch {
      return undefined;
    }
  }
  return cursor;
}

/**
 * JSON.stringify that survives circular references, BigInt values, and
 * objects with throwing getters. Always returns a printable string.
 */
export function safeStringify(value: unknown, maxLength = 4000): string {
  if (typeof value === 'string') {
    return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value;
  }

  const seen = new WeakSet<object>();

  let serialized: string;
  try {
    serialized = JSON.stringify(
      toSerializable(value),
      (_key, current: unknown) => {
        if (typeof current === 'bigint') return current.toString();
        if (typeof current === 'object' && current !== null) {
          if (seen.has(current)) return '[Circular]';
          seen.add(current);
        }
        return current;
      },
      2,
    );
  } catch {
    try {
      serialized = String(value);
    } catch {
      serialized = '[unserializable error]';
    }
  }

  if (serialized === undefined) {
    try {
      serialized = String(value);
    } catch {
      serialized = '[unserializable error]';
    }
  }

  return serialized.length > maxLength ? `${serialized.slice(0, maxLength)}...` : serialized;
}

/**
 * `JSON.stringify(new Error('x'))` is `"{}"` because `message`/`stack` are not
 * enumerable. Mirror them into a plain object first so the technical panel is
 * actually useful.
 */
function toSerializable(value: unknown): unknown {
  if (!(value instanceof Error)) return value;

  const mirrored: Record<string, unknown> = {};
  try {
    if (value.name) mirrored.name = value.name;
    if (value.message) mirrored.message = value.message;
    if (value.stack) mirrored.stack = value.stack;
  } catch {
    // Ignore errors from exotic subclasses.
  }
  return { ...mirrored, ...value };
}

/** Pulls `result_codes` out of a Horizon error, whether nested under `response.data.extras` or flat. */
export function extractResultCodes(
  error: unknown,
): { transaction?: string | undefined; operations: string[] } | undefined {
  const candidates = [
    deepGet(error, ['response', 'data', 'extras', 'result_codes']),
    deepGet(error, ['data', 'extras', 'result_codes']),
    deepGet(error, ['extras', 'result_codes']),
    deepGet(error, ['result_codes']),
  ];

  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;
    const transaction = readString(candidate, 'transaction');
    const rawOperations = candidate.operations;
    const operations = Array.isArray(rawOperations)
      ? rawOperations.filter((code): code is string => typeof code === 'string')
      : typeof rawOperations === 'string'
        ? [rawOperations]
        : [];
    if (transaction || operations.length > 0) {
      return { transaction, operations };
    }
  }

  return undefined;
}

function humanizeCode(code: string): string {
  const words = code
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  if (!words) return 'Request failed';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function categoryFromCode(code: string): StellarErrorCategory {
  if (/wallet|signer|signature|user_?reject|user_?cancel/i.test(code)) return 'wallet';
  if (/soroban|simulat|contract|host|footprint|restore/i.test(code)) return 'soroban';
  if (/network|horizon|rpc|timeout|fetch|connect/i.test(code)) return 'network';
  if (/tx_|op_|horizon|account|balance|asset|trust/i.test(code)) return 'classic';
  return 'unknown';
}

function collectSearchableText(error: unknown): string {
  const parts: string[] = [];

  if (typeof error === 'string') {
    parts.push(error);
  } else if (isRecord(error)) {
    const message = readString(error, 'message');
    if (message) parts.push(message);

    const detail = deepGet(error, ['response', 'data', 'detail']);
    if (typeof detail === 'string') parts.push(detail);

    const title = deepGet(error, ['response', 'data', 'title']);
    if (typeof title === 'string') parts.push(title);

    const code = readString(error, 'code');
    if (code) parts.push(code);
  }

  if (error instanceof Error && error.name && error.name !== 'Error') {
    parts.push(error.name);
  }

  return parts.join(' | ');
}

function explainSoroban(text: string, technical: string): StellarErrorExplanation | undefined {
  const contractMatch = text.match(/Error\(Contract,\s*#?(\d+)\)/);
  if (contractMatch) {
    return {
      category: 'soroban',
      title: 'Contract call failed',
      message: `The contract aborted the invocation with host error #${contractMatch[1]}. The contract's state or the arguments you passed did not satisfy its logic.`,
      hint: 'Check the argument types and contract state, then simulate again. The contract source maps this error number to a message.',
      code: `HOST_ERROR_CONTRACT_${contractMatch[1]}`,
      technical,
    };
  }

  if (/Error\(WasmVm|WasmVmException/i.test(text)) {
    return {
      category: 'soroban',
      title: 'Contract execution failed',
      message: 'The Soroban VM could not execute this contract call.',
      hint: 'Confirm the contract ID, the method name, and that the argument types match the contract signature.',
      code: 'SOROBAN_WASM_VM_ERROR',
      technical,
    };
  }

  if (/Error\(Auth|require_auth|Unauthorized|not authorized to perform/i.test(text)) {
    return {
      category: 'soroban',
      title: 'Contract authorization failed',
      message:
        'The contract call did not include the authorization it requires for one of the addresses involved.',
      hint: 'Sign the authorization entry for the required address, or pass the correct signer to the client.',
      code: 'SOROBAN_AUTH_ERROR',
      technical,
    };
  }

  if (/restore|archived|footprint|MissingLedgerEntry|not present in the ledger|ttl/i.test(text)) {
    return {
      category: 'soroban',
      title: 'Contract data needs restoring',
      message:
        'A ledger entry this call depends on has expired and has to be restored before the call can run.',
      hint: 'Simulate to get the footprint, then submit a RestoreFootprint operation. `rpc.Server.prepareTransaction` does this for you.',
      code: 'SOROBAN_RESTORE_REQUIRED',
      technical,
    };
  }

  if (/budget|ExceededLimit|CpuLimit|MemLimit|resources? exceeded|out of gas/i.test(text)) {
    return {
      category: 'soroban',
      title: 'Soroban resource budget exceeded',
      message: 'The simulated call used more CPU or memory than a single transaction is allowed.',
      hint: 'Pass smaller arguments, batch the work across several transactions, or increase the resource fee.',
      code: 'SOROBAN_BUDGET_EXCEEDED',
      technical,
    };
  }

  return undefined;
}

/**
 * Turns any raw Stellar/Soroban/wallet error into friendly copy. It never throws
 * and never assumes the input is an `Error` instance.
 */
export function explainStellarError(error: unknown): StellarErrorExplanation {
  if (error === null || error === undefined) {
    return {
      category: 'unknown',
      title: 'Something went wrong',
      message: 'No error details were provided, so there is nothing more specific to show.',
      hint: 'Try the action again. If it keeps failing, capture the technical details.',
      technical: 'No error object was passed to <StellarErrorAlert />.',
    };
  }

  const technical = safeStringify(error);
  const text = collectSearchableText(error);

  // 1. Horizon result codes (nested or flat) are the most specific signal available.
  const resultCodes = extractResultCodes(error);
  if (resultCodes) {
    const opCode = resultCodes.operations.find((code) => CLASSIC_RESULT_CODES[code]);
    const txCode = resultCodes.transaction;
    const primaryCode = opCode ?? (txCode && CLASSIC_RESULT_CODES[txCode] ? txCode : undefined);
    const copy = primaryCode ? CLASSIC_RESULT_CODES[primaryCode] : undefined;

    if (copy) {
      return {
        category: 'classic',
        title: copy.title,
        message: copy.message,
        hint: copy.hint,
        code: primaryCode,
        technical,
      };
    }

    const reportedCode = primaryCode ?? resultCodes.operations[0] ?? txCode;
    if (reportedCode) {
      const isOperationCode = reportedCode.startsWith(HORIZON_OP_PREFIX);
      return {
        category: 'classic',
        title: isOperationCode ? 'Operation rejected' : 'Transaction rejected',
        message: `Horizon rejected this ${isOperationCode ? 'operation' : 'transaction'} with result code ${reportedCode}.`,
        hint: 'Read the raw result codes below, fix the underlying condition, and resubmit.',
        code: reportedCode,
        technical,
      };
    }
  }

  // 2. Soroban host errors, usually surfaced as text.
  const sorobanExplanation = explainSoroban(text, technical);

  // 3. Wallet rejections and missing wallets.
  if (
    /user (?:declined|rejected|cancell?ed|denied)|(?:declined|rejected|cancell?ed|denied) by (?:the )?user|WalletNotFound|wallet (?:is )?not (?:found|installed)|no (?:stellar )?wallet|request rejected/i.test(
      text,
    )
  ) {
    return {
      category: 'wallet',
      title: 'Wallet request was not approved',
      message:
        'The wallet cancelled or refused this request, so nothing was submitted to the network.',
      hint: 'Open your wallet, approve the connection or signature request, then try again.',
      code: 'WALLET_REQUEST_REJECTED',
      technical,
    };
  }

  if (sorobanExplanation) {
    return sorobanExplanation;
  }

  // 4. StellarKitError-shaped `{ code, message }` objects (and any coded SDK error).
  const code = readString(error, 'code');
  if (code) {
    const message =
      readString(error, 'message') ??
      readString(error, 'detail') ??
      'The Stellar SDK reported an error with this code.';
    return {
      category: categoryFromCode(code),
      title: humanizeCode(code),
      message,
      hint: 'The technical details below contain the raw error from the Stellar SDK or network.',
      code,
      technical,
    };
  }

  // 5. Transport-level failures.
  if (
    /failed to fetch|networkerror|network request failed|econnrefused|econnreset|enotfound|etimedout|timed out|timeout|socket hang up|cors|50[234] |service unavailable|bad gateway/i.test(
      text,
    )
  ) {
    return {
      category: 'network',
      title: 'Cannot reach the Stellar network',
      message: 'The request to Horizon or the Soroban RPC endpoint did not complete.',
      hint: 'Check the Horizon/RPC URL for the selected network, then check your connection and retry.',
      code: 'NETWORK_REQUEST_FAILED',
      technical,
    };
  }

  // 6. Plain Error/string fallback: keep the message, drop the stack noise.
  const plainMessage =
    readString(error, 'message') ?? (typeof error === 'string' ? error : undefined);
  if (plainMessage) {
    return {
      category: 'unknown',
      title: 'Request failed',
      message: plainMessage,
      hint: 'Expand the technical details if you need the raw payload.',
      technical,
    };
  }

  return {
    category: 'unknown',
    title: 'Unexpected error',
    message: 'An unexpected error occurred while talking to the Stellar network.',
    hint: 'Retry the action. If it keeps happening, open the technical details and share them with the dApp team.',
    technical,
  };
}

export function StellarErrorAlert({
  error,
  onRetry,
  onDismiss,
  showTechnicalDetails = false,
  className = '',
}: StellarErrorAlertProps): React.ReactElement {
  const detailsId = useId();
  const [detailsOpen, setDetailsOpen] = useState<boolean>(showTechnicalDetails);
  const explanation = useMemo(() => explainStellarError(error), [error]);

  return (
    <div
      className={`loom-error-alert ${className}`.trim()}
      role="alert"
      data-loom-error-category={explanation.category}
      data-loom-error-code={explanation.code ?? 'unknown'}
    >
      <span className="loom-error-icon" aria-hidden="true">
        !
      </span>

      <div className="loom-error-body">
        <p className="loom-error-title">{explanation.title}</p>
        <p className="loom-error-message">{explanation.message}</p>
        {explanation.hint && <p className="loom-error-hint">{explanation.hint}</p>}

        <div className="loom-error-actions">
          {onRetry && (
            <button
              type="button"
              className="loom-error-btn loom-error-btn-primary"
              onClick={onRetry}
            >
              Retry
            </button>
          )}
          {onDismiss && (
            <button type="button" className="loom-error-btn" onClick={onDismiss}>
              Dismiss
            </button>
          )}
          <button
            type="button"
            className="loom-error-btn loom-error-btn-ghost"
            aria-expanded={detailsOpen}
            aria-controls={detailsId}
            onClick={() => setDetailsOpen((open) => !open)}
          >
            {detailsOpen ? 'Hide technical details' : 'Technical details'}
          </button>
        </div>

        {detailsOpen && (
          <pre id={detailsId} className="loom-error-details" tabIndex={0}>
            {explanation.code ? `code: ${explanation.code}\n` : ''}
            {explanation.technical}
          </pre>
        )}
      </div>
    </div>
  );
}
