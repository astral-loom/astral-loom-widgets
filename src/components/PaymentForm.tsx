import React, { useEffect, useId, useMemo, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import './PaymentForm.css';

export type PaymentMemoType = 'none' | 'text' | 'id' | 'hash' | 'return';

export interface PaymentFormAsset {
  code: string;
  issuer?: string;
}

export interface PaymentFormBalance {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  selling_liabilities?: string;
}

export interface PaymentFormPayload {
  sourcePublicKey: string;
  destination: string;
  /** Normalised decimal string with at most 7 decimal places. */
  amount: string;
  asset: PaymentFormAsset & { isNative: boolean };
  memo?: { type: Exclude<PaymentMemoType, 'none'>; value: string };
  network: NetworkName;
}

export interface PaymentFormProps {
  sourcePublicKey: string;
  /**
   * Horizon-style balance lines for the source account. When omitted, the
   * balances are fetched from Horizon for `sourcePublicKey`.
   */
  balances?: PaymentFormBalance[];
  network?: NetworkName;
  horizonUrl?: string;
  onSubmit: (payload: PaymentFormPayload) => Promise<void> | void;
  defaultAsset?: string | PaymentFormAsset;
  disabled?: boolean;
  className?: string;
  /** Reserve inputs used for the XLM Max calculation when balances are passed in. */
  subentryCount?: number;
  numSponsoring?: number;
  numSponsored?: number;
  /** Base reserve in XLM. Defaults to the current network value of 0.5. */
  baseReserve?: string;
}

interface AssetOption {
  key: string;
  code: string;
  issuer?: string;
  isNative: boolean;
  balance?: string;
  sellingLiabilities: string;
}

interface ReserveInfo {
  subentryCount: number;
  numSponsoring: number;
  numSponsored: number;
}

type FieldName = 'destination' | 'amount' | 'memo';

const STROOPS_PER_UNIT = 10_000_000n;
const MAX_MEMO_TEXT_BYTES = 28;
const MAX_MEMO_ID = 18_446_744_073_709_551_615n;
const DEFAULT_BASE_RESERVE = '0.5';

function parseStroops(value: string): bigint | null {
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(trimmed)) return null;
  const [whole = '0', fraction = ''] = trimmed.split('.');
  return BigInt(whole) * STROOPS_PER_UNIT + BigInt(fraction.padEnd(7, '0') || '0');
}

function formatStroops(stroops: bigint): string {
  const negative = stroops < 0n;
  const absolute = negative ? -stroops : stroops;
  const whole = absolute / STROOPS_PER_UNIT;
  const fraction = (absolute % STROOPS_PER_UNIT).toString().padStart(7, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole.toString()}${fraction ? `.${fraction}` : ''}`;
}

function assetKey(code: string, issuer?: string): string {
  return issuer ? `${code}:${issuer}` : 'native';
}

function toAssetOption(balance: PaymentFormBalance): AssetOption | null {
  if (balance.asset_type === 'native') {
    return {
      key: 'native',
      code: 'XLM',
      isNative: true,
      balance: balance.balance,
      sellingLiabilities: balance.selling_liabilities ?? '0',
    };
  }
  if (balance.asset_code && balance.asset_issuer) {
    return {
      key: assetKey(balance.asset_code, balance.asset_issuer),
      code: balance.asset_code,
      issuer: balance.asset_issuer,
      isNative: false,
      balance: balance.balance,
      sellingLiabilities: balance.selling_liabilities ?? '0',
    };
  }
  return null;
}

function defaultAssetOption(defaultAsset?: string | PaymentFormAsset): AssetOption {
  const asset =
    typeof defaultAsset === 'string' ? { code: defaultAsset } : (defaultAsset ?? { code: 'XLM' });
  const code = asset.code.trim() || 'XLM';
  const isNative = code.toUpperCase() === 'XLM' && !asset.issuer;
  return {
    key: isNative ? 'native' : assetKey(code, asset.issuer),
    code: isNative ? 'XLM' : code,
    ...(asset.issuer ? { issuer: asset.issuer } : {}),
    isNative,
    sellingLiabilities: '0',
  };
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function PaymentForm({
  sourcePublicKey,
  balances,
  network = 'testnet',
  horizonUrl,
  onSubmit,
  defaultAsset,
  disabled = false,
  className = '',
  subentryCount,
  numSponsoring,
  numSponsored,
  baseReserve = DEFAULT_BASE_RESERVE,
}: PaymentFormProps): React.ReactElement {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [destination, setDestination] = useState('');
  const [amount, setAmount] = useState('');
  const [memoType, setMemoType] = useState<PaymentMemoType>('none');
  const [memoValue, setMemoValue] = useState('');
  const [selectedKey, setSelectedKey] = useState<string>(
    () => defaultAssetOption(defaultAsset).key,
  );
  const [fetchedBalances, setFetchedBalances] = useState<PaymentFormBalance[] | null>(null);
  const [fetchedReserve, setFetchedReserve] = useState<ReserveInfo | null>(null);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const shouldFetch = balances === undefined;

  useEffect(() => {
    if (!shouldFetch) return;
    if (!StrKey.isValidEd25519PublicKey(sourcePublicKey)) {
      setFetchedBalances(null);
      setFetchError('Invalid source public key.');
      setLoadingBalances(false);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function fetchAccount() {
      setLoadingBalances(true);
      setFetchError(null);
      try {
        const url = horizonUrl || NETWORK_PRESETS[network].horizonUrl;
        const server = new Horizon.Server(url);
        cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(
          () => server.accounts().accountId(sourcePublicKey).call(),
          { signal },
        );
        if (!signal.aborted) {
          setFetchedBalances(account.balances as PaymentFormBalance[]);
          setFetchedReserve({
            subentryCount: account.subentry_count,
            numSponsoring: account.num_sponsoring,
            numSponsored: account.num_sponsored,
          });
        }
      } catch (err: unknown) {
        if (!signal.aborted) {
          setFetchError(err instanceof Error ? err.message : 'Failed to fetch balances');
        }
      } finally {
        if (!signal.aborted) setLoadingBalances(false);
      }
    }
    void fetchAccount();
    return () => {
      controller.abort();
    };
  }, [shouldFetch, sourcePublicKey, network, horizonUrl]);

  const options = useMemo<AssetOption[]>(() => {
    const lines = balances ?? fetchedBalances ?? [];
    const byKey = new Map<string, AssetOption>();
    for (const line of lines) {
      const option = toAssetOption(line);
      if (option) byKey.set(option.key, option);
    }
    const fallback = defaultAssetOption(defaultAsset);
    if (!byKey.has(fallback.key)) byKey.set(fallback.key, fallback);
    if (!byKey.has('native')) {
      byKey.set('native', {
        key: 'native',
        code: 'XLM',
        isNative: true,
        sellingLiabilities: '0',
      });
    }
    const all = [...byKey.values()];
    return all.sort((a, b) =>
      a.isNative === b.isNative ? a.code.localeCompare(b.code) : a.isNative ? -1 : 1,
    );
  }, [balances, fetchedBalances, defaultAsset]);

  const selected = options.find((option) => option.key === selectedKey) ?? options[0];

  const reserveInfo: ReserveInfo = {
    subentryCount: subentryCount ?? fetchedReserve?.subentryCount ?? 0,
    numSponsoring: numSponsoring ?? fetchedReserve?.numSponsoring ?? 0,
    numSponsored: numSponsored ?? fetchedReserve?.numSponsored ?? 0,
  };
  const baseReserveStroops = parseStroops(baseReserve) ?? parseStroops(DEFAULT_BASE_RESERVE) ?? 0n;
  const reserveUnits = Math.max(
    0,
    2 + reserveInfo.subentryCount + reserveInfo.numSponsoring - reserveInfo.numSponsored,
  );
  const minimumReserveStroops = baseReserveStroops * BigInt(reserveUnits);

  const spendableStroops = useMemo<bigint | null>(() => {
    if (!selected || selected.balance === undefined) return null;
    const balanceStroops = parseStroops(selected.balance);
    if (balanceStroops === null) return null;
    const liabilities = parseStroops(selected.sellingLiabilities) ?? 0n;
    const reserve = selected.isNative ? minimumReserveStroops : 0n;
    const spendable = balanceStroops - liabilities - reserve;
    return spendable > 0n ? spendable : 0n;
  }, [selected, minimumReserveStroops]);

  const controlsDisabled = disabled || submitting;

  function clearError(field: FieldName) {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function validate(): Partial<Record<FieldName, string>> {
    const next: Partial<Record<FieldName, string>> = {};
    const dest = destination.trim();
    const isMuxed = StrKey.isValidMed25519PublicKey(dest);
    if (!dest) {
      next.destination = 'Enter a destination address.';
    } else if (!isMuxed && !StrKey.isValidEd25519PublicKey(dest)) {
      next.destination = 'Destination must be a valid Stellar address starting with G or M.';
    }

    const amountStroops = parseStroops(amount);
    if (!amount.trim()) {
      next.amount = 'Enter an amount.';
    } else if (amountStroops === null) {
      next.amount = 'Amount must be a number with at most 7 decimal places.';
    } else if (amountStroops <= 0n) {
      next.amount = 'Amount must be greater than zero.';
    } else if (spendableStroops !== null && amountStroops > spendableStroops) {
      next.amount = `Amount exceeds your spendable balance of ${formatStroops(spendableStroops)} ${selected?.code ?? ''}.`;
    }

    if (memoType !== 'none') {
      const value = memoValue.trim();
      if (isMuxed) {
        next.memo =
          'A muxed (M...) destination already carries its memo id. Choose memo type None.';
      } else if (!value) {
        next.memo = 'Enter a memo value or choose memo type None.';
      } else if (memoType === 'text' && utf8ByteLength(memoValue) > MAX_MEMO_TEXT_BYTES) {
        next.memo = `Text memos cannot exceed ${MAX_MEMO_TEXT_BYTES} UTF-8 bytes.`;
      } else if (memoType === 'id') {
        if (!/^\d+$/.test(value) || BigInt(value) > MAX_MEMO_ID) {
          next.memo = 'ID memos must be an unsigned 64-bit integer.';
        }
      } else if (memoType === 'hash' || memoType === 'return') {
        const hex = value.startsWith('0x') || value.startsWith('0X') ? value.slice(2) : value;
        if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
          next.memo = `${memoType === 'hash' ? 'Hash' : 'Return'} memos must be 32 bytes written as 64 hex characters.`;
        }
      }
    }
    return next;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled || !selected) return;
    setSubmitted(false);
    setSubmitError(null);
    const validation = validate();
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    const amountStroops = parseStroops(amount) ?? 0n;
    const memo =
      memoType === 'none'
        ? undefined
        : {
            type: memoType,
            value:
              memoType === 'hash' || memoType === 'return'
                ? memoValue
                    .trim()
                    .replace(/^0[xX]/, '')
                    .toLowerCase()
                : memoType === 'text'
                  ? memoValue
                  : memoValue.trim(),
          };
    const payload: PaymentFormPayload = {
      sourcePublicKey,
      destination: destination.trim(),
      amount: formatStroops(amountStroops),
      asset: {
        code: selected.code,
        ...(selected.issuer ? { issuer: selected.issuer } : {}),
        isNative: selected.isNative,
      },
      ...(memo ? { memo } : {}),
      network,
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
      setSubmitted(true);
      setAmount('');
      setMemoType('none');
      setMemoValue('');
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Payment submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const errorMessages = [errors.destination, errors.amount, errors.memo].filter(
    (message): message is string => Boolean(message),
  );
  const alertMessage = submitError ?? fetchError;
  const memoBytes = utf8ByteLength(memoValue);

  return (
    <form
      className={`loom-payment-form ${className}`.trim()}
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
    >
      <h3>Send payment</h3>

      <div className="loom-payment-field">
        <label htmlFor={`${uid}-destination`}>Destination</label>
        <input
          id={`${uid}-destination`}
          type="text"
          value={destination}
          placeholder="G... or M..."
          autoComplete="off"
          spellCheck={false}
          disabled={controlsDisabled}
          aria-invalid={Boolean(errors.destination)}
          aria-describedby={errors.destination ? `${uid}-destination-error` : undefined}
          onChange={(event) => {
            setDestination(event.target.value);
            clearError('destination');
          }}
        />
        {errors.destination && (
          <p id={`${uid}-destination-error`} className="loom-payment-field-error">
            {errors.destination}
          </p>
        )}
      </div>

      <div className="loom-payment-field">
        <label htmlFor={`${uid}-asset`}>Asset</label>
        <select
          id={`${uid}-asset`}
          value={selected?.key ?? 'native'}
          disabled={controlsDisabled}
          onChange={(event) => {
            setSelectedKey(event.target.value);
            clearError('amount');
          }}
        >
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.code}
              {option.issuer ? ` (${option.issuer.slice(0, 6)}...${option.issuer.slice(-4)})` : ''}
            </option>
          ))}
        </select>
        {loadingBalances ? (
          <p role="status" className="loom-payment-hint">
            Loading balances...
          </p>
        ) : spendableStroops !== null && selected ? (
          <p className="loom-payment-hint">
            Available: {formatStroops(spendableStroops)} {selected.code}
            {selected.isNative
              ? ` (keeps the ${formatStroops(minimumReserveStroops)} XLM minimum reserve)`
              : ''}
          </p>
        ) : (
          <p className="loom-payment-hint">Balance unavailable.</p>
        )}
      </div>

      <div className="loom-payment-field">
        <label htmlFor={`${uid}-amount`}>Amount</label>
        <div className="loom-payment-amount-row">
          <input
            id={`${uid}-amount`}
            type="text"
            inputMode="decimal"
            value={amount}
            placeholder="0.0000000"
            autoComplete="off"
            spellCheck={false}
            disabled={controlsDisabled}
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={errors.amount ? `${uid}-amount-error` : undefined}
            onChange={(event) => {
              setAmount(event.target.value);
              clearError('amount');
            }}
          />
          <button
            type="button"
            className="loom-payment-max"
            disabled={controlsDisabled || spendableStroops === null || spendableStroops <= 0n}
            onClick={() => {
              if (spendableStroops !== null) {
                setAmount(formatStroops(spendableStroops));
                clearError('amount');
              }
            }}
          >
            Max
          </button>
        </div>
        {errors.amount && (
          <p id={`${uid}-amount-error`} className="loom-payment-field-error">
            {errors.amount}
          </p>
        )}
      </div>

      <div className="loom-payment-memo-row">
        <div className="loom-payment-field">
          <label htmlFor={`${uid}-memo-type`}>Memo type</label>
          <select
            id={`${uid}-memo-type`}
            value={memoType}
            disabled={controlsDisabled}
            onChange={(event) => {
              setMemoType(event.target.value as PaymentMemoType);
              clearError('memo');
            }}
          >
            <option value="none">None</option>
            <option value="text">Text</option>
            <option value="id">ID</option>
            <option value="hash">Hash</option>
            <option value="return">Return</option>
          </select>
        </div>
        <div className="loom-payment-field loom-payment-memo-value">
          <label htmlFor={`${uid}-memo`}>Memo</label>
          <input
            id={`${uid}-memo`}
            type="text"
            value={memoValue}
            autoComplete="off"
            spellCheck={false}
            disabled={controlsDisabled || memoType === 'none'}
            aria-invalid={Boolean(errors.memo)}
            aria-describedby={errors.memo ? `${uid}-memo-error` : `${uid}-memo-hint`}
            onChange={(event) => {
              setMemoValue(event.target.value);
              clearError('memo');
            }}
          />
          {memoType === 'text' && !errors.memo && (
            <p id={`${uid}-memo-hint`} className="loom-payment-hint">
              {memoBytes}/{MAX_MEMO_TEXT_BYTES} bytes
            </p>
          )}
          {errors.memo && (
            <p id={`${uid}-memo-error`} className="loom-payment-field-error">
              {errors.memo}
            </p>
          )}
        </div>
      </div>

      {(errorMessages.length > 0 || alertMessage) && (
        <div role="alert" className="loom-payment-alert">
          {alertMessage && <p>{alertMessage}</p>}
          {errorMessages.length > 0 && (
            <ul>
              {errorMessages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {submitted && (
        <p role="status" className="loom-payment-success">
          Payment submitted.
        </p>
      )}

      <button
        type="submit"
        className="loom-payment-submit"
        disabled={controlsDisabled}
        aria-busy={submitting}
      >
        {submitting ? 'Sending...' : 'Send payment'}
      </button>
      {submitting && (
        <span role="status" className="loom-payment-sr-status">
          Submitting payment...
        </span>
      )}
    </form>
  );
}
