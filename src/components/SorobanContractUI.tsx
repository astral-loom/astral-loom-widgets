import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Account,
  Address,
  Contract,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName, SIMULATION_SOURCE_ACCOUNT } from '../network';
import { CopyButton, EmptyState, Heading, truncateKey } from '../primitives';
import type { HeadingLevel } from '../primitives';
import { ErrorIcon, SuccessIcon } from './StatusIcons';
import './SorobanContractUI.css';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';

export interface SorobanInvocationHistoryItem {
  method: string;
  argsStr: string;
  timestamp: number;
  status: 'success' | 'error';
}

export interface SorobanContractUIProps {
  contractId: string;
  network?: NetworkName;
  rpcUrl?: string | undefined;
  /**
   * A pre-configured Soroban RPC client to use instead of building one from
   * `rpcUrl` / `network`. When given, `rpcUrl` is ignored; `network` still
   * selects the passphrase the simulated transaction is built for.
   */
  sorobanServer?: rpc.Server | undefined;
  /** Initial method name for embedding prefilled contract examples. */
  initialMethod?: string;
  /** Initial comma-separated arguments for embedding prefilled contract examples. */
  initialArgs?: string;
  /** Persist recent invocations in localStorage and show a collapsible Recent Calls list. */
  enableHistory?: boolean;
  /** Maximum number of recent invocations to persist per contract (default: 10). */
  maxHistoryItems?: number;
  className?: string;
  headingLevel?: HeadingLevel;
}

const METHOD_ERROR = 'Method name is required';
const HISTORY_KEY_PREFIX = 'astral-loom:soroban-history:';

function formatBigIntSafe(value: unknown): string {
  return JSON.stringify(value, (_key, val) => (typeof val === 'bigint' ? val.toString() : val), 2);
}

function parseArgs(argsStr: string): { args: unknown[] } | null {
  if (!argsStr.trim()) return { args: [] };
  try {
    return { args: JSON.parse(`[${argsStr}]`) as unknown[] };
  } catch {
    return null;
  }
}

function toScValArg(raw: unknown): xdr.ScVal {
  if (typeof raw === 'string') {
    const prefixMatch = raw.match(
      /^(address|symbol|string|bool|u32|i32|u64|i64|u128|i128|void):(.*)$/,
    );
    if (prefixMatch) {
      const type = prefixMatch[1];
      const val = prefixMatch[2];
      if (type !== undefined && val !== undefined) {
        if (type === 'address') return new Address(val).toScVal();
        if (type === 'void') return xdr.ScVal.scvVoid();
        if (type === 'bool') return nativeToScVal(val === 'true', { type: 'bool' });
        if (type === 'u32' || type === 'i32') return nativeToScVal(Number(val), { type });
        if (type === 'u64' || type === 'i64' || type === 'u128' || type === 'i128') {
          return nativeToScVal(BigInt(val), { type });
        }
        if (type === 'symbol') return nativeToScVal(val, { type: 'symbol' });
        return nativeToScVal(val, { type: 'string' });
      }
    }
    if (StrKey.isValidEd25519PublicKey(raw) || StrKey.isValidContract(raw)) {
      return new Address(raw).toScVal();
    }
  }
  return nativeToScVal(raw);
}

function historyStorageKey(network: NetworkName, contractId: string): string {
  return `${HISTORY_KEY_PREFIX}${network}:${contractId}`;
}

function isHistoryItem(value: unknown): value is SorobanInvocationHistoryItem {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate['method'] === 'string' &&
    typeof candidate['argsStr'] === 'string' &&
    typeof candidate['timestamp'] === 'number' &&
    Number.isFinite(candidate['timestamp']) &&
    (candidate['status'] === 'success' || candidate['status'] === 'error')
  );
}

function readStoredHistory(key: string, maxItems: number): SorobanInvocationHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const storage = window.localStorage;
    if (!storage) return [];
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isHistoryItem).slice(0, maxItems);
  } catch {
    return [];
  }
}

function writeStoredHistory(key: string, items: SorobanInvocationHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore SecurityError, QuotaExceededError, or unavailable storage
  }
}

function removeStoredHistory(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

export function SorobanContractUI({
  contractId,
  network = 'testnet',
  rpcUrl,
  sorobanServer,
  initialMethod = '',
  initialArgs = '',
  enableHistory = false,
  maxHistoryItems = 10,
  className = '',
  headingLevel = 3,
}: SorobanContractUIProps): React.ReactElement {
  const { messages, formatDate } = useLoomLocale();
  const [method, setMethod] = useState(initialMethod);
  const [argsStr, setArgsStr] = useState(initialArgs);
  const [result, setResult] = useState<string | null>(null);
  const [rawXdr, setRawXdr] = useState<string | null>(null);
  const [resultView, setResultView] = useState<'formatted' | 'raw'>('formatted');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [methodError, setMethodError] = useState<string | null>(null);
  const [argsError, setArgsError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [history, setHistory] = useState<SorobanInvocationHistoryItem[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  const methodInputId = useId();
  const argsInputId = useId();
  const submitHintId = useId();
  const methodErrorId = useId();
  const argsErrorId = useId();
  const helpId = useId();
  const historyPanelId = useId();
  const active = useRef<AbortController | null>(null);
  const alertRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLPreElement | null>(null);

  const safeMaxHistory = Math.max(1, Math.trunc(maxHistoryItems));
  const storageKey = historyStorageKey(network, contractId);
  const isValidContract = StrKey.isValidContract(contractId);

  // Move focus to the result once a simulation completes so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  useEffect(() => {
    setLoading(false);
    setError(null);
    setMethodError(null);
    setArgsError(null);
    setResult(null);
    setRawXdr(null);
    setResultView('formatted');
    return () => active.current?.abort();
  }, [contractId, network, rpcUrl, sorobanServer]);

  useEffect(() => {
    if (!enableHistory || !isValidContract) {
      setHistory([]);
      return;
    }
    setHistory(readStoredHistory(storageKey, safeMaxHistory));
  }, [enableHistory, isValidContract, storageKey, safeMaxHistory]);

  const summaryMessages = [methodError, argsError, error].filter((m): m is string => m !== null);
  const hasAlert = summaryMessages.length > 0;
  useEffect(() => {
    if (hasAlert) alertRef.current?.focus();
  }, [hasAlert, methodError, argsError, error]);

  const appendHistory = (entry: SorobanInvocationHistoryItem) => {
    if (!enableHistory) return;
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, safeMaxHistory);
      writeStoredHistory(storageKey, next);
      return next;
    });
  };

  const simulateCall = async (
    e?: React.FormEvent,
    overrideMethod?: string,
    overrideArgsStr?: string,
  ) => {
    e?.preventDefault();
    const targetMethod = (overrideMethod ?? method).trim();
    const targetArgsStr = overrideArgsStr ?? argsStr;
    if (!isValidContract) return;

    const mErr = targetMethod ? null : METHOD_ERROR;
    const parsed = parseArgs(targetArgsStr);
    const aErr = parsed ? null : messages.invalidArguments;
    setMethodError(mErr);
    setArgsError(aErr);
    if (mErr || aErr || !parsed) {
      setError(null);
      return;
    }

    active.current?.abort();
    active.current = new AbortController();
    const { signal } = active.current;
    setLoading(true);
    setError(null);
    setResult(null);
    setRawXdr(null);
    setResultView('formatted');

    try {
      const preset = NETWORK_PRESETS[network];
      const server = sorobanServer ?? new rpc.Server(rpcUrl ?? preset.rpcUrl);
      const scValArgs = parsed.args.map((arg) => toScValArg(arg));
      const contract = new Contract(contractId);

      const account = new Account(SIMULATION_SOURCE_ACCOUNT, '0');
      const tx = new TransactionBuilder(account, {
        fee: '100',
        networkPassphrase: preset.networkPassphrase,
      })
        .addOperation(contract.call(targetMethod, ...scValArgs))
        .setTimeout(30)
        .build();

      if (!sorobanServer) cancelOnAbort(server.httpClient, signal);
      const simResult = await withExponentialRetry(() => server.simulateTransaction(tx), {
        signal,
      });
      if (signal.aborted) return;

      if (rpc.Api.isSimulationError(simResult)) {
        throw new Error(simResult.error);
      }

      if (rpc.Api.isSimulationRestore(simResult)) {
        throw new Error(
          interpolate(messages.restoreRequired, { fee: simResult.restorePreamble.minResourceFee }),
        );
      }

      if (rpc.Api.isSimulationSuccess(simResult)) {
        if (simResult.result?.retval) {
          const retval = simResult.result.retval;
          const decoded = scValToNative(retval);
          let encodedXdr: string | null = null;
          try {
            encodedXdr = retval.toXDR('base64');
          } catch {
            encodedXdr = null;
          }
          setRawXdr(encodedXdr);
          setResult(`${messages.simulationSuccess}\n${formatBigIntSafe(decoded)}`);
        } else {
          setRawXdr(null);
          setResult(messages.simulationSuccessNoReturn);
        }
        appendHistory({
          method: targetMethod,
          argsStr: targetArgsStr,
          timestamp: Date.now(),
          status: 'success',
        });
      } else {
        throw new Error(messages.simulationFailed);
      }
    } catch (err: unknown) {
      if (!signal.aborted) {
        setError(err instanceof Error ? err.message : String(err));
        appendHistory({
          method: targetMethod,
          argsStr: targetArgsStr,
          timestamp: Date.now(),
          status: 'error',
        });
      }
    } finally {
      if (!signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleReplay = (item: SorobanInvocationHistoryItem) => {
    setMethod(item.method);
    setArgsStr(item.argsStr);
    setMethodError(null);
    setArgsError(null);
    void simulateCall(undefined, item.method, item.argsStr);
  };

  const handleClearHistory = () => {
    setHistory([]);
    removeStoredHistory(storageKey);
  };

  if (!isValidContract) {
    return (
      <EmptyState
        variant="error"
        className={`soroban-contract-ui loom-soroban-ui ${className}`.trim()}
      >
        <Heading level={headingLevel}>{messages.invalidContractTitle}</Heading>
        <p className="error-box">
          <ErrorIcon />
          <span>{messages.invalidContractMessage}</span>
        </p>
      </EmptyState>
    );
  }

  const displayedResult = resultView === 'raw' && rawXdr !== null ? rawXdr : (result ?? '');

  return (
    <form
      className={`soroban-contract-ui loom-soroban-ui ${className}`.trim()}
      onSubmit={simulateCall}
      aria-busy={loading}
    >
      <Heading level={headingLevel}>
        {interpolate(messages.contractTitle, { contractId: truncateKey(contractId, 8, 8, 20) })}
      </Heading>

      <div className="form-group">
        <label htmlFor={methodInputId}>{messages.methodName}</label>
        <input
          id={methodInputId}
          type="text"
          value={method}
          onChange={(e) => {
            setMethod(e.target.value);
            setMethodError(null);
          }}
          onBlur={() => setMethodError(method.trim() ? null : METHOD_ERROR)}
          aria-required="true"
          autoComplete="off"
          placeholder={messages.methodPlaceholder}
          aria-invalid={methodError ? 'true' : undefined}
          aria-describedby={methodError ? methodErrorId : undefined}
        />
        {methodError && (
          <span id={methodErrorId} className="field-error">
            {methodError}
          </span>
        )}
      </div>

      <div className="form-group">
        <label htmlFor={argsInputId}>{messages.argumentsLabel}</label>
        <input
          id={argsInputId}
          type="text"
          value={argsStr}
          onChange={(e) => {
            setArgsStr(e.target.value);
            setArgsError(null);
          }}
          autoComplete="off"
          placeholder={messages.argumentsPlaceholder}
          aria-invalid={argsError ? 'true' : undefined}
          aria-describedby={
            [argsError ? argsErrorId : null, helpOpen ? helpId : null].filter(Boolean).join(' ') ||
            undefined
          }
        />
        {argsError && (
          <span id={argsErrorId} className="field-error">
            {argsError}
          </span>
        )}
        <button
          type="button"
          className="syntax-toggle"
          aria-expanded={helpOpen}
          aria-controls={helpId}
          onClick={() => setHelpOpen((o) => !o)}
        >
          {helpOpen ? 'Hide syntax help' : 'Show syntax help'}
        </button>
        {helpOpen && (
          <div id={helpId} className="syntax-help">
            Typed prefixes, quoted in JSON:
            <ul>
              <li>
                <code>&quot;address:G...&quot;</code>
              </li>
              <li>
                <code>&quot;i128:100&quot;</code>
              </li>
              <li>
                <code>&quot;bool:true&quot;</code>
              </li>
            </ul>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={loading || !method.trim()}
        aria-describedby={!method.trim() ? submitHintId : undefined}
      >
        {loading ? messages.simulating : messages.simulateInvocation}
      </button>
      <span id={submitHintId} className="loom-sr-only">
        Enter a method name to enable simulation.
      </span>
      <span className="loom-sr-only" role="status" aria-live="polite">
        {loading ? 'Simulating contract call' : ''}
      </span>

      {hasAlert && (
        <div ref={alertRef} role="alert" tabIndex={-1} className="error-box">
          <ErrorIcon />
          {summaryMessages.length > 1 && <strong>Please fix the following:</strong>}
          <ul>
            {summaryMessages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {result && (
        <div className="result-panel">
          <div className="result-toolbar">
            {rawXdr !== null && (
              <div className="result-view-toggle" role="group" aria-label="Result format">
                <button
                  type="button"
                  className={`result-toolbar-btn ${resultView === 'formatted' ? 'is-active' : ''}`.trim()}
                  aria-pressed={resultView === 'formatted'}
                  onClick={() => setResultView('formatted')}
                >
                  Formatted
                </button>
                <button
                  type="button"
                  className={`result-toolbar-btn ${resultView === 'raw' ? 'is-active' : ''}`.trim()}
                  aria-pressed={resultView === 'raw'}
                  onClick={() => setResultView('raw')}
                >
                  Raw XDR
                </button>
              </div>
            )}
            <CopyButton
              value={displayedResult}
              label="Copy Result"
              copiedLabel={messages.copiedLabel}
              copySuccessStatus={messages.copySuccessStatus}
              ariaLabel="Copy simulation result"
              className="result-toolbar-btn result-copy-btn"
            />
          </div>
          <div className="result-box" role="status">
            <SuccessIcon className="loom-icon-success" />
            <pre
              ref={resultRef}
              className="result-box-content"
              tabIndex={-1}
              role="region"
              aria-label="Simulation result"
            >
              {displayedResult}
            </pre>
          </div>
        </div>
      )}

      {enableHistory && (
        <div className="soroban-history">
          <div className="soroban-history-header">
            <button
              type="button"
              className="soroban-history-toggle"
              aria-expanded={historyOpen}
              aria-controls={historyPanelId}
              onClick={() => setHistoryOpen((prev) => !prev)}
            >
              Recent Calls ({history.length})
            </button>
            {historyOpen && history.length > 0 && (
              <button type="button" className="soroban-history-clear" onClick={handleClearHistory}>
                Clear History
              </button>
            )}
          </div>
          {historyOpen && (
            <div id={historyPanelId} className="soroban-history-panel">
              {history.length === 0 ? (
                <p className="soroban-history-empty">No recent calls for this contract.</p>
              ) : (
                <ul className="soroban-history-list">
                  {history.map((item, idx) => (
                    <li
                      key={`${item.timestamp}-${item.method}-${idx}`}
                      className="soroban-history-item"
                    >
                      <div className="soroban-history-meta">
                        <div className="soroban-history-title">
                          <code className="soroban-history-method">{item.method}</code>
                          <span
                            className={`soroban-history-status soroban-history-status-${item.status}`}
                          >
                            {item.status === 'success' ? 'Success' : 'Error'}
                          </span>
                        </div>
                        {item.argsStr && (
                          <code className="soroban-history-args">{item.argsStr}</code>
                        )}
                        <span className="soroban-history-time">
                          {formatDate(item.timestamp, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="soroban-history-replay"
                        onClick={() => handleReplay(item)}
                        disabled={loading}
                        aria-label={`Replay ${item.method}`}
                      >
                        Replay
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </form>
  );
}
