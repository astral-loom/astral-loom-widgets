import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  Account,
  Address,
  Asset,
  Contract,
  StrKey,
  TransactionBuilder,
  rpc,
  scValToNative,
} from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName, SIMULATION_SOURCE_ACCOUNT } from '../network';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import './SacTokenCard.css';

export interface SacTokenCardProps {
  contractId?: string;
  assetCode?: string;
  assetIssuer?: string;
  accountAddress?: string;
  spenderAddress?: string;
  network?: NetworkName;
  rpcUrl?: string;
  className?: string;
}

interface TokenDetails {
  name: string;
  symbol: string;
  decimals: number;
  balance?: string;
  allowance?: string;
}

interface LoadState {
  loading: boolean;
  details: TokenDetails | null;
  error: string | null;
}

function resolveContractId(
  contractId: string | undefined,
  assetCode: string | undefined,
  assetIssuer: string | undefined,
  network: NetworkName,
): string {
  if (contractId !== undefined) {
    if (assetCode !== undefined || assetIssuer !== undefined) {
      throw new Error('Provide either a contract ID or classic asset details, not both.');
    }
    return contractId;
  }
  if (!assetCode?.trim()) throw new Error('Provide a contract ID or classic asset code.');

  const asset = assetIssuer
    ? new Asset(assetCode.trim(), assetIssuer)
    : assetCode.trim().toUpperCase() === 'XLM'
      ? Asset.native()
      : null;
  if (!asset) {
    throw new Error('A classic asset issuer is required unless the asset is native XLM.');
  }
  return asset.contractId(NETWORK_PRESETS[network].networkPassphrase);
}

function toBigInt(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new Error('The token returned an invalid integer amount.');
}

export function formatSacAmount(value: bigint, decimals: number): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
    throw new Error('The token returned an invalid decimals value.');
  }

  const negative = value < 0n;
  const absolute = negative ? -value : value;
  if (decimals === 0) return `${negative ? '-' : ''}${absolute}`;

  const digits = absolute.toString().padStart(decimals + 1, '0');
  const integer = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals);
  let fractionEnd = fraction.length;
  while (fractionEnd > 0 && fraction.charCodeAt(fractionEnd - 1) === 48) {
    fractionEnd -= 1;
  }
  const trimmedFraction = fraction.slice(0, fractionEnd);
  return `${negative ? '-' : ''}${integer}${trimmedFraction ? `.${trimmedFraction}` : ''}`;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`The token returned an invalid ${label}.`);
  }
  return value;
}

function asDecimals(value: unknown): number {
  if (
    (typeof value !== 'number' && typeof value !== 'bigint') ||
    !Number.isInteger(Number(value)) ||
    Number(value) < 0 ||
    Number(value) > 255
  ) {
    throw new Error('The token returned an invalid decimals value.');
  }
  return Number(value);
}

async function simulateRead(
  server: rpc.Server,
  contractId: string,
  method: string,
  args: Address[],
  network: NetworkName,
  signal: AbortSignal,
): Promise<unknown> {
  const preset = NETWORK_PRESETS[network];
  const contract = new Contract(contractId);
  const transaction = new TransactionBuilder(new Account(SIMULATION_SOURCE_ACCOUNT, '0'), {
    fee: '100',
    networkPassphrase: preset.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args.map((address) => address.toScVal())))
    .setTimeout(30)
    .build();

  const result = await withExponentialRetry(() => server.simulateTransaction(transaction), {
    signal,
  });
  if (signal.aborted) throw signal.reason;
  if (rpc.Api.isSimulationError(result)) throw new Error(result.error);
  if (rpc.Api.isSimulationRestore(result)) {
    throw new Error(
      `The SAC contract requires a ledger restore (resource fee ${result.restorePreamble.minResourceFee}).`,
    );
  }
  if (!rpc.Api.isSimulationSuccess(result) || !result.result?.retval) {
    throw new Error('The SAC read simulation did not return a value.');
  }
  return scValToNative(result.result.retval);
}

export function SacTokenCard({
  contractId: contractIdProp,
  assetCode,
  assetIssuer,
  accountAddress,
  spenderAddress,
  network = 'testnet',
  rpcUrl,
  className = '',
}: SacTokenCardProps): React.ReactElement {
  const titleId = useId();
  const contract = useMemo(() => {
    try {
      return { value: resolveContractId(contractIdProp, assetCode, assetIssuer, network) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, [contractIdProp, assetCode, assetIssuer, network]);

  const contractId = 'value' in contract ? contract.value : null;
  const validationError =
    'error' in contract
      ? contract.error
      : !contractId || !StrKey.isValidContract(contractId)
        ? 'Invalid Stellar Asset Contract ID.'
        : accountAddress && !StrKey.isValidEd25519PublicKey(accountAddress)
          ? 'Invalid account address.'
          : spenderAddress && !StrKey.isValidEd25519PublicKey(spenderAddress)
            ? 'Invalid spender address.'
            : null;
  const [state, setState] = useState<LoadState>({
    loading: true,
    details: null,
    error: null,
  });

  useEffect(() => {
    if (!contractId || validationError) {
      setState({ loading: false, details: null, error: validationError });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    setState({ loading: true, details: null, error: null });

    void (async () => {
      try {
        const server = new rpc.Server(rpcUrl ?? NETWORK_PRESETS[network].rpcUrl);
        cancelOnAbort(server.httpClient, signal);

        const name = asString(
          await simulateRead(server, contractId, 'name', [], network, signal),
          'name',
        );
        const symbol = asString(
          await simulateRead(server, contractId, 'symbol', [], network, signal),
          'symbol',
        );
        const decimals = asDecimals(
          await simulateRead(server, contractId, 'decimals', [], network, signal),
        );
        const details: TokenDetails = { name, symbol, decimals };

        if (accountAddress) {
          const balance = toBigInt(
            await simulateRead(
              server,
              contractId,
              'balance',
              [new Address(accountAddress)],
              network,
              signal,
            ),
          );
          details.balance = formatSacAmount(balance, decimals);
        }

        if (accountAddress && spenderAddress) {
          const allowance = toBigInt(
            await simulateRead(
              server,
              contractId,
              'allowance',
              [new Address(accountAddress), new Address(spenderAddress)],
              network,
              signal,
            ),
          );
          details.allowance = formatSacAmount(allowance, decimals);
        }

        if (!signal.aborted) setState({ loading: false, details, error: null });
      } catch (error) {
        if (!signal.aborted) {
          setState({
            loading: false,
            details: null,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();

    return () => controller.abort();
  }, [accountAddress, contractId, network, rpcUrl, spenderAddress, validationError]);

  return (
    <section className={`loom-sac-token-card ${className}`.trim()} aria-labelledby={titleId}>
      <h2 id={titleId}>SAC Token</h2>
      {contractId && (
        <p className="loom-sac-token-contract">
          Contract ID: <code>{contractId}</code>
        </p>
      )}
      {state.loading && (
        <p className="loom-sac-token-status" role="status" aria-live="polite">
          Loading token details…
        </p>
      )}
      {(validationError || state.error) && (
        <p className="loom-sac-token-error" role="alert">
          {validationError ?? state.error}
        </p>
      )}
      {state.details && (
        <dl className="loom-sac-token-details">
          <div>
            <dt>Name</dt>
            <dd>{state.details.name}</dd>
          </div>
          <div>
            <dt>Symbol</dt>
            <dd>{state.details.symbol}</dd>
          </div>
          <div>
            <dt>Decimals</dt>
            <dd>{state.details.decimals}</dd>
          </div>
          {state.details.balance !== undefined && (
            <div>
              <dt>Balance</dt>
              <dd>
                {state.details.balance} {state.details.symbol}
              </dd>
            </div>
          )}
          {state.details.allowance !== undefined && (
            <div>
              <dt>Allowance</dt>
              <dd>
                {state.details.allowance} {state.details.symbol}
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}
