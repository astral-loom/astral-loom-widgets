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
import { EmptyState, Heading, truncateKey } from '../primitives';
import type { HeadingLevel } from '../primitives';
import { ErrorIcon, SuccessIcon } from './StatusIcons';
import './SorobanContractUI.css';

export interface SorobanContractUIProps {
  contractId: string;
  network?: NetworkName;
  rpcUrl?: string;
  /**
   * A pre-configured Soroban RPC client to use instead of building one from
   * `rpcUrl` / `network`. When given, `rpcUrl` is ignored; `network` still
   * selects the passphrase the simulated transaction is built for.
   */
  sorobanServer?: rpc.Server;
  /** Initial method name for embedding prefilled contract examples. */
  initialMethod?: string;
  /** Initial comma-separated arguments for embedding prefilled contract examples. */
  initialArgs?: string;
  className?: string;
  headingLevel?: HeadingLevel;
}

function formatBigIntSafe(value: unknown): string {
  return JSON.stringify(value, (_key, val) => (typeof val === 'bigint' ? val.toString() : val), 2);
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
  const [method, setMethod] = useState(initialMethod);
  const [argsStr, setArgsStr] = useState(initialArgs);
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const methodInputId = useId();
  const argsInputId = useId();
  const submitHintId = useId();
  const active = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLPreElement | null>(null);

  // Move focus to the result once a simulation completes so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  useEffect(() => {
    setLoading(false);
    setError(null);
    setResult(null);
    return () => active.current?.abort();
  }, [contractId, network, rpcUrl]);

  const isValidContract = StrKey.isValidContract(contractId);

  const simulateCall = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedMethod = method.trim();
    if (!trimmedMethod || !isValidContract || loading) return;

    active.current?.abort();
    active.current = new AbortController();
    const { signal } = active.current;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const preset = NETWORK_PRESETS[network];
      const server = sorobanServer ?? new rpc.Server(rpcUrl ?? preset.rpcUrl);

      let parsedArgs: unknown[] = [];
      if (argsStr.trim()) {
        try {
          parsedArgs = JSON.parse(`[${argsStr}]`) as unknown[];
        } catch (parseErr) {
          throw new Error('Arguments must be valid JSON values separated by commas', {
            cause: parseErr,
          });
        }
      }

      const scValArgs = parsedArgs.map((arg) => toScValArg(arg));
      const contract = new Contract(contractId);

      const account = new Account(SIMULATION_SOURCE_ACCOUNT, '0');
      const tx = new TransactionBuilder(account, {
        fee: '100',
        networkPassphrase: preset.networkPassphrase,
      })
        .addOperation(contract.call(trimmedMethod, ...scValArgs))
        .setTimeout(30)
        .build();

      cancelOnAbort(server.httpClient, signal);
      const simResult = await withExponentialRetry(() => server.simulateTransaction(tx), {
        signal,
      });
      if (signal.aborted) return;

      if (rpc.Api.isSimulationError(simResult)) {
        throw new Error(simResult.error);
      }

      if (rpc.Api.isSimulationRestore(simResult)) {
        throw new Error(
          `Contract state has expired and must be restored first (min restore fee: ${simResult.restorePreamble.minResourceFee} stroops).`,
        );
      }

      if (rpc.Api.isSimulationSuccess(simResult)) {
        if (simResult.result?.retval) {
          const decoded = scValToNative(simResult.result.retval);
          setResult(`Simulation Success:\n${formatBigIntSafe(decoded)}`);
        } else {
          setResult('Simulation Success: (no return value)');
        }
      } else {
        throw new Error('Simulation failed or is not ready');
      }
    } catch (err: unknown) {
      if (!signal.aborted) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (!signal.aborted) {
        setLoading(false);
      }
    }
  };

  if (!isValidContract) {
    return (
      <EmptyState
        variant="error"
        className={`soroban-contract-ui loom-soroban-ui ${className}`.trim()}
      >
        <Heading level={headingLevel}>Invalid Soroban Contract ID</Heading>
        <p className="error-box">
          <ErrorIcon />
          <span>Expected a valid 56-character C-prefixed Soroban contract StrKey.</span>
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
      <Heading level={headingLevel}>Soroban Contract: {truncateKey(contractId, 8, 8, 20)}</Heading>

      <div className="form-group">
        <label htmlFor={methodInputId}>Method Name</label>
        <input
          id={methodInputId}
          type="text"
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          aria-required="true"
          autoComplete="off"
          placeholder="e.g. balance"
        />
      </div>

      <div className="form-group">
        <label htmlFor={argsInputId}>Arguments (comma-separated JSON or typed prefixes)</label>
        <input
          id={argsInputId}
          type="text"
          value={argsStr}
          onChange={(e) => setArgsStr(e.target.value)}
          autoComplete="off"
          placeholder='e.g. "address:G...", "i128:1000", 42'
        />
      </div>

      <button
        type="submit"
        disabled={loading || !method.trim()}
        aria-describedby={!method.trim() ? submitHintId : undefined}
      >
        {loading ? 'Simulating...' : 'Simulate Invocation'}
      </button>
      <span id={submitHintId} className="loom-sr-only">
        Enter a method name to enable simulation.
      </span>
      <span className="loom-sr-only" role="status" aria-live="polite">
        {loading ? 'Simulating contract call' : ''}
      </span>

      {error && (
        <EmptyState variant="error" className="error-box">
          <ErrorIcon />
          <span>{error}</span>
        </EmptyState>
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
