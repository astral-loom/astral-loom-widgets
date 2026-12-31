import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Account,
  Address,
  Contract,
  StrKey,
  Transaction,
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

/** Minimal wallet surface needed to execute a Soroban invocation. */
export interface SorobanWalletAdapter {
  /** Resolve the connected account's public key, connecting if needed. */
  getPublicKey(): Promise<string>;
  /** Connect the wallet and resolve its public key. */
  connect(): Promise<string>;
  /** Sign the assembled transaction and resolve the signed transaction XDR. */
  signTransaction(tx: Transaction, network: NetworkName): Promise<string>;
}

/** Receipt handed to `onTxConfirmed` once a write lands on-chain. */
export interface SorobanTxConfirmedReceipt {
  hash: string;
  ledger: number;
  status: rpc.Api.GetTransactionStatus.SUCCESS;
  /** Decoded contract return value, when the invocation returned one. */
  returnValue?: unknown;
}

export type SorobanContractUIMode = 'simulate' | 'execute';

export interface SorobanContractUIProps {
  contractId: string;
  network?: NetworkName;
  rpcUrl?: string;
  className?: string;
  headingLevel?: number;
  initialMethod?: string;
  initialArgs?: string;
  sorobanServer?: rpc.Server;
  /**
   * Optional wallet adapter. When provided, a Simulate/Execute mode toggle is
   * rendered and execute mode submits a real transaction. When omitted the
   * widget stays in read-only simulation mode.
   */
  walletAdapter?: SorobanWalletAdapter;
  /** Called once with the confirmed receipt after an executed invocation. */
  onTxConfirmed?: (receipt: SorobanTxConfirmedReceipt) => void;
  /** Initial mode when a wallet adapter is supplied. Defaults to simulate. */
  initialMode?: SorobanContractUIMode;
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
  walletAdapter,
  onTxConfirmed,
  initialMode = 'simulate',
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
  const [mode, setMode] = useState<SorobanContractUIMode>(
    walletAdapter && initialMode === 'execute' ? 'execute' : 'simulate',
  );
  const [txStatus, setTxStatus] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txLedger, setTxLedger] = useState<number | null>(null);

  const alertRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const hintId = useId();
  const alertId = useId();
  const helpId = useId();
  const modeGroupId = useId();
  const txStatusId = useId();

  const methodInputId = useId();
  const argsInputId = useId();
  const active = useRef<AbortController | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLoading(false);
    setError(null);
    setResult(null);
    setAnnouncement('');
    setTxStatus(null);
    setTxHash(null);
    setTxLedger(null);
    return () => active.current?.abort();
  }, [contractId, network, rpcUrl]);

  useEffect(() => {
    return () => {
      active.current?.abort();
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);

  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  const isValidContract = StrKey.isValidContract(contractId);

  const parseArgs = (): unknown[] | null => {
    if (!argsStr.trim()) {
      setArgsInvalid(false);
      return [];
    }
    try {
      const parsed = JSON.parse(`[${argsStr}]`) as unknown[];
      setArgsInvalid(false);
      return parsed;
    } catch {
      setArgsInvalid(true);
      return null;
    }
  };

  const buildCallTransaction = (
    sourceAccount: string,
    trimmedMethod: string,
    parsedArgs: unknown[],
  ): Transaction => {
    const preset = NETWORK_PRESETS[network];
    const scValArgs = parsedArgs.map((arg) => toScValArg(arg));
    const contract = new Contract(contractId);
    const account = new Account(sourceAccount, '0');
    return new TransactionBuilder(account, {
      fee: '100',
      networkPassphrase: preset.networkPassphrase,
    })
      .addOperation(contract.call(trimmedMethod, ...scValArgs))
      .setTimeout(30)
      .build();
  };

  const waitForConfirmation = (
    server: rpc.Server,
    hash: string,
    signal: AbortSignal,
  ): Promise<rpc.Api.GetTransactionResponse> => {
    const POLL_INTERVAL_MS = 1000;
    const MAX_ATTEMPTS = 30;
    let attempts = 0;
    return new Promise<rpc.Api.GetTransactionResponse>((resolve, reject) => {
      const tick = async () => {
        if (signal.aborted) {
          reject(signal.reason ?? new Error('Aborted'));
          return;
        }
        try {
          const response = await server.getTransaction(hash);
          if (signal.aborted) {
            reject(signal.reason ?? new Error('Aborted'));
            return;
          }
          if (response.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) {
            resolve(response);
            return;
          }
        } catch (pollError) {
          if (signal.aborted) {
            reject(signal.reason ?? new Error('Aborted'));
            return;
          }
          attempts += 1;
          if (attempts >= MAX_ATTEMPTS) {
            reject(pollError);
            return;
          }
        }
        attempts += 1;
        if (attempts >= MAX_ATTEMPTS) {
          reject(new Error(messages.transactionTimedOut));
          return;
        }
        pollTimer.current = setTimeout(tick, POLL_INTERVAL_MS);
      };
      void tick();
    });
  };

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

      const parsedArgs = parseArgs();
      if (parsedArgs === null) {
        setError(messages.invalidArguments);
        setAnnouncement('Simulation failed');
        return;
      }

      const tx = buildCallTransaction(SIMULATION_SOURCE_ACCOUNT, trimmedMethod, parsedArgs);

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

  const executeCall = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedMethod = method.trim();
    if (!trimmedMethod) {
      setMethodError('Method name is required');
      setMethodTouched(true);
      return;
    }
    if (!isValidContract || !walletAdapter) return;

    active.current?.abort();
    if (pollTimer.current) clearTimeout(pollTimer.current);
    active.current = new AbortController();
    const { signal } = active.current;
    setLoading(true);
    setError(null);
    setResult(null);
    setAnnouncement('');
    setTxStatus(messages.connectingWallet);
    setTxHash(null);
    setTxLedger(null);

    try {
      const preset = NETWORK_PRESETS[network];
      const server = sorobanServer ?? new rpc.Server(rpcUrl ?? preset.rpcUrl);

      const parsedArgs = parseArgs();
      if (parsedArgs === null) {
        setError(messages.invalidArguments);
        setAnnouncement('Simulation failed');
        return;
      }

      let publicKey: string;
      try {
        publicKey = await walletAdapter.getPublicKey();
        if (!publicKey) publicKey = await walletAdapter.connect();
      } catch {
        throw new Error(messages.walletConnectionFailed);
      }
      if (signal.aborted) return;

      const sourceAccount = await withExponentialRetry(() => server.getAccount(publicKey), {
        signal,
      });
      if (signal.aborted) return;

      const tx = buildCallTransaction(sourceAccount.accountId(), trimmedMethod, parsedArgs);
      if (!sorobanServer) cancelOnAbort(server.httpClient, signal);
      setTxStatus(messages.simulating);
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
      if (!rpc.Api.isSimulationSuccess(simResult)) {
        throw new Error(messages.simulationFailed);
      }

      const assembled = rpc.assembleTransaction(tx, simResult).build();
      setTxStatus(messages.signingTransaction);
      let signedXdr: string;
      try {
        signedXdr = await walletAdapter.signTransaction(assembled, network);
      } catch {
        throw new Error(messages.walletSignFailed);
      }
      if (signal.aborted) return;

      const signedTx = new Transaction(signedXdr, preset.networkPassphrase);
      setTxStatus(messages.submittingTransaction);
      const sendResult = await withExponentialRetry(() => server.sendTransaction(signedTx), {
        signal,
      });
      if (signal.aborted) return;

      if (sendResult.status === 'ERROR') {
        throw new Error(messages.transactionRejected);
      }
      if (sendResult.status === 'TRY_AGAIN_LATER') {
        throw new Error(messages.transactionRejected);
      }

      const hash = sendResult.hash;
      setTxHash(hash);
      setTxStatus(messages.transactionPending);
      const confirmation = await waitForConfirmation(server, hash, signal);
      if (signal.aborted) return;

      if (confirmation.status === rpc.Api.GetTransactionStatus.FAILED) {
        setTxLedger(confirmation.ledger);
        throw new Error(messages.transactionFailed);
      }
      if (confirmation.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
        throw new Error(messages.transactionTimedOut);
      }

      const decodedReturn = confirmation.returnValue
        ? scValToNative(confirmation.returnValue)
        : undefined;
      setTxLedger(confirmation.ledger);
      setTxStatus(messages.transactionConfirmed);
      setResult(
        [
          messages.transactionConfirmed,
          interpolate(messages.transactionHash, { hash }),
          interpolate(messages.transactionLedger, { ledger: confirmation.ledger }),
          ...(decodedReturn !== undefined
            ? [`${messages.returnValueLabel} ${formatBigIntSafe(decodedReturn)}`]
            : []),
        ].join('\n'),
      );
      setAnnouncement(messages.transactionConfirmed);
      onTxConfirmed?.({
        hash,
        ledger: confirmation.ledger,
        status: rpc.Api.GetTransactionStatus.SUCCESS,
        ...(decodedReturn !== undefined ? { returnValue: decodedReturn } : {}),
      });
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
  const busy = loading;
  const liveMessage = busy ? (txStatus ?? messages.simulating) : announcement;

  return (
    <form
      className={`soroban-contract-ui loom-soroban-ui ${className}`.trim()}
      onSubmit={mode === 'execute' ? executeCall : simulateCall}
      aria-busy={busy}
    >
      <Heading level={Math.min(6, Math.max(1, headingLevel)) as 1 | 2 | 3 | 4 | 5 | 6}>
        {interpolate(messages.contractTitle, { contractId: truncateKey(contractId, 8, 8, 20) })}
      </Heading>

      {walletAdapter && (
        <div className="form-group" role="radiogroup" aria-labelledby={modeGroupId}>
          <span className="mode-label" id={modeGroupId}>
            {messages.modeLabel}
          </span>
          <div className="mode-options">
            <label>
              <input
                type="radio"
                name={`${modeGroupId}-mode`}
                value="simulate"
                checked={mode === 'simulate'}
                disabled={busy}
                onChange={() => {
                  setMode('simulate');
                  setError(null);
                  setResult(null);
                  setTxStatus(null);
                }}
              />
              {messages.simulateMode}
            </label>
            <label>
              <input
                type="radio"
                name={`${modeGroupId}-mode`}
                value="execute"
                checked={mode === 'execute'}
                disabled={busy}
                onChange={() => {
                  setMode('execute');
                  setError(null);
                  setResult(null);
                  setTxStatus(null);
                }}
              />
              {messages.executeMode}
            </label>
          </div>
        </div>
      )}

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
        disabled={busy || methodEmpty}
        aria-describedby={methodEmpty ? hintId : undefined}
      >
        {busy
          ? (txStatus ?? messages.simulating)
          : mode === 'execute'
            ? messages.executeInvocation
            : messages.simulateInvocation}
      </button>
      {methodEmpty && <span id={hintId}>Enter a method name</span>}

      {txStatus && (
        <p className="tx-status" id={txStatusId}>
          {txStatus}
          {txHash ? ` — ${interpolate(messages.transactionHash, { hash: txHash })}` : ''}
          {txLedger !== null
            ? ` — ${interpolate(messages.transactionLedger, { ledger: txLedger })}`
            : ''}
        </p>
      )}

      <LiveRegion message={liveMessage} />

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
