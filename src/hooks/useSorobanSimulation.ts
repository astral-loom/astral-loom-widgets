import { useCallback, useEffect, useRef, useState } from 'react';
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
import { NETWORK_PRESETS, SIMULATION_SOURCE_ACCOUNT, type NetworkName } from '../network';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';

export interface UseSorobanSimulationOptions {
  /** Soroban contract ID (`C...`, 56 chars) */
  contractId: string;
  /** Target Stellar network preset (default: `'testnet'`) */
  network?: NetworkName;
  /** Optional Soroban RPC URL override */
  rpcUrl?: string | undefined;
  /** Optional pre-configured Soroban RPC client (overrides `rpcUrl`) */
  sorobanServer?: rpc.Server | undefined;
}

export interface UseSorobanSimulationResult {
  isValidContract: boolean;
  result: string | null;
  rawXdr: string | null;
  decodedResult: unknown;
  loading: boolean;
  error: string | null;
  simulate: (method: string, argsStr?: string) => Promise<void>;
  reset: () => void;
}

/** BigInt-safe JSON serializer for decoded ScVal return values. */
export function formatBigIntSafe(value: unknown): string {
  return JSON.stringify(value, (_key, val) => (typeof val === 'bigint' ? val.toString() : val), 2);
}

/** Parses comma-separated JSON arguments into a JS array, or `null` when invalid. */
export function parseSorobanArgs(argsStr: string): { args: unknown[] } | null {
  if (!argsStr.trim()) return { args: [] };
  try {
    return { args: JSON.parse(`[${argsStr}]`) as unknown[] };
  } catch {
    return null;
  }
}

/** Converts a parsed JSON value or typed prefix string into a Soroban `xdr.ScVal`. */
export function toScValArg(raw: unknown): xdr.ScVal {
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

/**
 * Headless hook that validates a Soroban contract ID, encodes arguments,
 * simulates invocations against Soroban RPC with retry and abort handling,
 * and cleans up in-flight requests on prop change or unmount.
 */
export function useSorobanSimulation({
  contractId,
  network = 'testnet',
  rpcUrl,
  sorobanServer,
}: UseSorobanSimulationOptions): UseSorobanSimulationResult {
  const { messages } = useLoomLocale();
  const [result, setResult] = useState<string | null>(null);
  const [rawXdr, setRawXdr] = useState<string | null>(null);
  const [decodedResult, setDecodedResult] = useState<unknown>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = useRef<AbortController | null>(null);
  const isValidContract = StrKey.isValidContract(contractId);

  const reset = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setLoading(false);
    setError(null);
    setResult(null);
    setRawXdr(null);
    setDecodedResult(undefined);
  }, []);

  useEffect(() => {
    setLoading(false);
    setError(null);
    setResult(null);
    setRawXdr(null);
    setDecodedResult(undefined);
    return () => {
      active.current?.abort();
    };
  }, [contractId, network, rpcUrl, sorobanServer]);

  const simulate = useCallback(
    async (method: string, argsStr = '') => {
      const trimmedMethod = method.trim();
      if (!trimmedMethod || !isValidContract) return;

      const parsed = parseSorobanArgs(argsStr);
      if (!parsed) {
        setError(messages.invalidArguments);
        setResult(null);
        setRawXdr(null);
        setDecodedResult(undefined);
        return;
      }

      active.current?.abort();
      active.current = new AbortController();
      const { signal } = active.current;

      setLoading(true);
      setError(null);
      setResult(null);
      setRawXdr(null);
      setDecodedResult(undefined);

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
          .addOperation(contract.call(trimmedMethod, ...scValArgs))
          .setTimeout(30)
          .build();

        if (!sorobanServer) {
          cancelOnAbort(server.httpClient, signal);
        }
        const simResult = await withExponentialRetry(() => server.simulateTransaction(tx), {
          signal,
        });
        if (signal.aborted) return;

        if (rpc.Api.isSimulationError(simResult)) {
          throw new Error(simResult.error);
        }

        if (rpc.Api.isSimulationRestore(simResult)) {
          throw new Error(
            interpolate(messages.restoreRequired, {
              fee: simResult.restorePreamble.minResourceFee,
            }),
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
            setDecodedResult(decoded);
            setRawXdr(encodedXdr);
            setResult(`${messages.simulationSuccess}\n${formatBigIntSafe(decoded)}`);
          } else {
            setDecodedResult(undefined);
            setRawXdr(null);
            setResult(messages.simulationSuccessNoReturn);
          }
        } else {
          throw new Error(messages.simulationFailed);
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
    },
    [contractId, isValidContract, messages, network, rpcUrl, sorobanServer],
  );

  return {
    isValidContract,
    result,
    rawXdr,
    decodedResult,
    loading,
    error,
    simulate,
    reset,
  };
}
