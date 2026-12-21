import React, { useEffect, useId, useRef, useState } from 'react';
import type { rpc } from '@stellar/stellar-sdk';
import type { NetworkName } from '../network';
import { EmptyState, Heading, truncateKey } from '../primitives';
import type { HeadingLevel } from '../primitives';
import { ErrorIcon, SuccessIcon } from './StatusIcons';
import { parseSorobanArgs, useSorobanSimulation } from '../hooks/useSorobanSimulation';
import './SorobanContractUI.css';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';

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
  className?: string;
  headingLevel?: HeadingLevel;
}

const METHOD_ERROR = 'Method name is required';

export function SorobanContractUI({
  contractId,
  network = 'testnet',
  rpcUrl,
  sorobanServer,
  initialMethod = '',
  initialArgs = '',
  className = '',
  headingLevel = 3,
}: SorobanContractUIProps): React.ReactElement {
  const { messages } = useLoomLocale();
  const [method, setMethod] = useState(initialMethod);
  const [argsStr, setArgsStr] = useState(initialArgs);
  const [methodError, setMethodError] = useState<string | null>(null);
  const [argsError, setArgsError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  const { isValidContract, result, loading, error, simulate } = useSorobanSimulation({
    contractId,
    network,
    rpcUrl,
    sorobanServer,
  });

  const methodInputId = useId();
  const argsInputId = useId();
  const submitHintId = useId();
  const methodErrorId = useId();
  const argsErrorId = useId();
  const helpId = useId();
  const alertRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLPreElement | null>(null);

  // Move focus to the result once a simulation completes so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  useEffect(() => {
    setMethodError(null);
    setArgsError(null);
  }, [contractId, network, rpcUrl, sorobanServer]);

  const summaryMessages = [methodError, argsError, error].filter((m): m is string => m !== null);
  const hasAlert = summaryMessages.length > 0;
  useEffect(() => {
    if (hasAlert) alertRef.current?.focus();
  }, [hasAlert, methodError, argsError, error]);

  const simulateCall = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedMethod = method.trim();
    if (!isValidContract) return;

    const mErr = trimmedMethod ? null : METHOD_ERROR;
    const parsed = parseSorobanArgs(argsStr);
    const aErr = parsed ? null : messages.invalidArguments;
    setMethodError(mErr);
    setArgsError(aErr);
    if (mErr || aErr) {
      return;
    }

    await simulate(trimmedMethod, argsStr);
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
        <div className="result-box" role="status">
          <SuccessIcon className="loom-icon-success" />
          <pre
            ref={resultRef}
            className="result-box-content"
            tabIndex={-1}
            role="region"
            aria-label="Simulation result"
          >
            {result}
          </pre>
        </div>
      )}
    </form>
  );
}
