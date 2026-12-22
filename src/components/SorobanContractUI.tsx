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
import { EmptyState, Heading, LiveRegion, truncateKey } from '../primitives';
import './SorobanContractUI.css';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';

export interface SorobanContractUIProps {
  contractId: string;
  network?: NetworkName;
  rpcUrl?: string;
  className?: string;
  headingLevel?: number;
  initialMethod?: string;
  initialArgs?: string;
  sorobanServer?: rpc.Server;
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
  className = '',
  headingLevel = 3,
  initialMethod = '',
  initialArgs = '',
  sorobanServer,
}: SorobanContractUIProps): React.ReactElement {
  const { messages } = useLoomLocale();
  const [method, setMethod] = useState(initialMethod);
  const [argsStr, setArgsStr] = useState(initialArgs);
  const [result, setResult] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [argsInvalid, setArgsInvalid] = useState(false);
  const [methodError, setMethodError] = useState<string | null>(null);
  const [methodTouched, setMethodTouched] = useState(false);
  const [showSyntaxHelp, setShowSyntaxHelp] = useState(false);

  const alertRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const hintId = useId();
  const alertId = useId();
  const helpId = useId();

  const methodInputId = useId();
  const argsInputId = useId();
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    setLoading(false);
    setError(null);
    setResult(null);
    setAnnouncement('');
    return () => active.current?.abort();
  }, [contractId, network, rpcUrl]);

  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  const isValidContract = StrKey.isValidContract(contractId);

  const simulateCall = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedMethod = method.trim();
    if (!trimmedMethod) {
      setMethodError('Method name is required');
      setMethodTouched(true);
      return;
    }
    if (!isValidContract) return;

    active.current?.abort();
    active.current = new AbortController();
    const { signal } = active.current;
    setLoading(true);
    setError(null);
    setResult(null);
    setAnnouncement('');

    try {
      const preset = NETWORK_PRESETS[network];
      const server = sorobanServer ?? new rpc.Server(rpcUrl ?? preset.rpcUrl);

      let parsedArgs: unknown[] = [];
      if (argsStr.trim()) {
        try {
          parsedArgs = JSON.parse(`[${argsStr}]`) as unknown[];
          setArgsInvalid(false);
        } catch (_parseErr) {
          setArgsInvalid(true);
          setError(messages.invalidArguments);
          setAnnouncement('Simulation failed');
          return;
        }
      } else {
        setArgsInvalid(false);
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
          const decoded = scValToNative(simResult.result.retval);
          setResult(`${messages.simulationSuccess}\n${formatBigIntSafe(decoded)}`);
        } else {
          setResult(messages.simulationSuccessNoReturn);
        }
        setAnnouncement('Simulation succeeded');
      } else {
        throw new Error(messages.simulationFailed);
      }
    } catch (err: unknown) {
      if (!signal.aborted) {
        setError(err instanceof Error ? err.message : String(err));
        setAnnouncement('Simulation failed');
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
        <Heading level={Math.min(6, Math.max(1, headingLevel)) as 1 | 2 | 3 | 4 | 5 | 6}>
          {messages.invalidContractTitle}
        </Heading>
        <p className="error-box">{messages.invalidContractMessage}</p>
      </EmptyState>
    );
  }

  const methodEmpty = !method.trim();
  const argsDescribedBy = argsInvalid ? alertId : showSyntaxHelp ? helpId : undefined;

  return (
    <form
      className={`soroban-contract-ui loom-soroban-ui ${className}`.trim()}
      onSubmit={simulateCall}
      aria-busy={loading}
    >
      <Heading level={Math.min(6, Math.max(1, headingLevel)) as 1 | 2 | 3 | 4 | 5 | 6}>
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
            if (e.target.value.trim()) setMethodError(null);
          }}
          onBlur={() => {
            setMethodTouched(true);
            if (!method.trim()) setMethodError('Method name is required');
          }}
          placeholder={messages.methodPlaceholder}
          aria-required="true"
          aria-invalid={methodError ? 'true' : undefined}
          aria-describedby={methodError ? alertId : undefined}
        />
      </div>

      <div className="form-group">
        <label htmlFor={argsInputId}>{messages.argumentsLabel}</label>
        <input
          id={argsInputId}
          type="text"
          value={argsStr}
          onChange={(e) => {
            setArgsStr(e.target.value);
            setArgsInvalid(false);
            if (error === messages.invalidArguments) setError(null);
          }}
          placeholder={messages.argumentsPlaceholder}
          aria-invalid={argsInvalid ? 'true' : undefined}
          aria-describedby={argsDescribedBy}
        />
        <button
          type="button"
          onClick={() => setShowSyntaxHelp((v) => !v)}
          aria-expanded={showSyntaxHelp}
          aria-controls={helpId}
        >
          {showSyntaxHelp ? 'Hide syntax help' : 'Show syntax help'}
        </button>
        {showSyntaxHelp && <div id={helpId}>address:G... i128:100 bool:true</div>}
      </div>

      <button
        type="submit"
        disabled={loading || methodEmpty}
        aria-describedby={methodEmpty ? hintId : undefined}
      >
        {loading ? messages.simulating : messages.simulateInvocation}
      </button>
      {methodEmpty && <span id={hintId}>Enter a method name</span>}

      <LiveRegion message={loading ? messages.simulating : announcement} />

      {error && (
        <div ref={alertRef} tabIndex={-1} role="alert" id={alertId}>
          {error}
        </div>
      )}
      {methodError && methodTouched && !error && (
        <div ref={alertRef} tabIndex={-1} role="alert" id={alertId}>
          {methodError}
        </div>
      )}

      {result && (
        <div ref={resultRef} tabIndex={-1} role="region" aria-label="Simulation result">
          <pre className="result-box">
            <svg aria-hidden="true" />
            {result}
          </pre>
        </div>
      )}
    </form>
  );
}
