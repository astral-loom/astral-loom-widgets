import React, { useId, useRef, useState } from 'react';
import { AssetBadge } from './AssetBadge';
import './AmountInput.css';

export interface AmountInputProps {
  /** Controlled amount as a decimal string, e.g. "12.5000000" */
  value?: string;
  /** Initial amount for uncontrolled use */
  defaultValue?: string;
  /** Called with the next amount string whenever it changes */
  onChange?: (value: string) => void;
  /** Visible label. Defaults to "Amount", or "Amount in <assetCode>" when an asset is set */
  label?: string;
  id?: string;
  name?: string;
  placeholder?: string;
  /** Asset shown in an <AssetBadge /> next to the field, e.g. "XLM" */
  assetCode?: string;
  /** Issuer public key for issued assets (omit only for native XLM) */
  assetIssuer?: string;
  /** Optional URL to the asset's icon */
  assetIconUrl?: string;
  /** Which side of the field the asset badge sits on (default: "suffix") */
  assetPosition?: 'prefix' | 'suffix';
  /** Maximum digits allowed after the decimal point (default: 7, Stellar precision) */
  maxDecimals?: number;
  /** Smallest accepted amount, as a decimal string. Compared with BigInt precision */
  minAmount?: string;
  /** Largest accepted amount, as a decimal string. Also enables the Max button */
  maxAmount?: string;
  /** Fiat price of one unit of the asset. Enables the fiat preview when supplied */
  fiatRate?: number;
  /** ISO 4217 currency code for the fiat preview (default: "USD") */
  fiatCurrency?: string;
  /** Locale used to format the fiat preview */
  locale?: string;
  /** Hint shown under the field when there is no error */
  helperText?: string;
  /** External error message. Overrides the built-in bounds validation message */
  error?: string;
  disabled?: boolean;
  required?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

const CANDIDATE_PATTERN = /^\d*(?:\.\d*)?$/;
const BOUND_PATTERN = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

function normalizeMaxDecimals(maxDecimals: number): number {
  if (!Number.isFinite(maxDecimals)) return 7;
  return Math.max(0, Math.floor(maxDecimals));
}

function isValidCandidate(value: string, maxDecimals: number): boolean {
  if (!CANDIDATE_PATTERN.test(value)) return false;
  if (maxDecimals === 0) return !value.includes('.');
  const fraction = value.split('.')[1] ?? '';
  return fraction.length <= maxDecimals;
}

/**
 * Fits a supplied amount (defaultValue / maxAmount) into the field by
 * truncating excess decimal digits. Returns null when it is not a
 * plain non-negative decimal string.
 */
function fitToDecimals(value: string, maxDecimals: number): string | null {
  const trimmed = value.trim();
  if (!BOUND_PATTERN.test(trimmed)) return null;
  const [whole = '', fraction = ''] = trimmed.split('.');
  const wholePart = whole === '' ? '0' : whole;
  if (maxDecimals === 0) return wholePart;
  const fractionPart = fraction.slice(0, maxDecimals);
  return fractionPart === '' && !trimmed.includes('.') ? wholePart : `${wholePart}.${fractionPart}`;
}

function fractionLength(value: string): number {
  return value.split('.')[1]?.length ?? 0;
}

function toScaledBigInt(value: string, scale: number): bigint | null {
  const trimmed = value.trim();
  if (!BOUND_PATTERN.test(trimmed)) return null;
  const [whole = '', fraction = ''] = trimmed.split('.');
  const paddedFraction = (fraction + '0'.repeat(scale)).slice(0, scale);
  return BigInt(`${whole === '' ? '0' : whole}${paddedFraction}`);
}

/**
 * Exact decimal comparison on BigInt fixed-point values, so amounts
 * past float precision (large balances, single stroops) compare
 * correctly. Returns -1, 0 or 1, or null for non-decimal input.
 */
function compareDecimals(a: string, b: string): number | null {
  const scale = Math.max(fractionLength(a), fractionLength(b));
  const left = toScaledBigInt(a, scale);
  const right = toScaledBigInt(b, scale);
  if (left === null || right === null) return null;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function getValidationError(
  value: string,
  maxDecimals: number,
  minAmount?: string,
  maxAmount?: string,
): string | null {
  if (value === '' || value === '.') return null;
  if (!BOUND_PATTERN.test(value)) return 'Enter a valid amount.';
  if (fractionLength(value) > maxDecimals) {
    return `Amount can have at most ${maxDecimals} decimal places.`;
  }
  if (maxAmount !== undefined && BOUND_PATTERN.test(maxAmount.trim())) {
    const comparison = compareDecimals(value, maxAmount);
    if (comparison !== null && comparison > 0) {
      return `Amount must not exceed ${maxAmount.trim()}.`;
    }
  }
  if (minAmount !== undefined && BOUND_PATTERN.test(minAmount.trim())) {
    const comparison = compareDecimals(value, minAmount);
    if (comparison !== null && comparison < 0) {
      return `Amount must be at least ${minAmount.trim()}.`;
    }
    return null;
  }
  const comparison = compareDecimals(value, '0');
  if (comparison !== null && comparison <= 0) return 'Amount must be greater than 0.';
  return null;
}

function formatFiat(
  value: string,
  fiatRate: number | undefined,
  fiatCurrency: string,
  locale: string | undefined,
): string | null {
  if (fiatRate === undefined || !Number.isFinite(fiatRate) || fiatRate < 0) return null;
  if (value !== '' && value !== '.' && !BOUND_PATTERN.test(value)) return null;
  const numeric = value === '' || value === '.' ? 0 : Number(value);
  const converted = numeric * fiatRate;
  if (!Number.isFinite(converted)) return null;
  const currency = fiatCurrency.trim() || 'USD';
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(converted);
  } catch {
    return `${currency} ${converted.toFixed(2)}`;
  }
}

/**
 * Precision-safe amount field for Stellar assets. Uses a text input
 * with a decimal keyboard hint, so there is no scroll-wheel stepping,
 * no scientific notation, and no float drift in the value itself.
 */
export function AmountInput({
  value,
  defaultValue,
  onChange,
  label,
  id,
  name,
  placeholder,
  assetCode,
  assetIssuer,
  assetIconUrl,
  assetPosition = 'suffix',
  maxDecimals: maxDecimalsProp = 7,
  minAmount,
  maxAmount,
  fiatRate,
  fiatCurrency = 'USD',
  locale,
  helperText,
  error,
  disabled = false,
  required = false,
  className = '',
}: AmountInputProps): React.ReactElement {
  const maxDecimals = normalizeMaxDecimals(maxDecimalsProp);
  const reactId = useId().replace(/:/g, '');
  const inputId = id ?? `loom-amount-input-${reactId}`;
  const helperId = `${inputId}-helper`;
  const fiatId = `${inputId}-fiat`;
  const errorId = `${inputId}-error`;
  const inputRef = useRef<HTMLInputElement>(null);

  const [uncontrolledValue, setUncontrolledValue] = useState<string>(() =>
    defaultValue === undefined ? '' : (fitToDecimals(defaultValue, maxDecimals) ?? ''),
  );
  const isControlled = value !== undefined;
  const currentValue = isControlled ? value : uncontrolledValue;

  const fittedMax = maxAmount === undefined ? null : fitToDecimals(maxAmount, maxDecimals);
  const validationError = getValidationError(currentValue, maxDecimals, minAmount, maxAmount);
  const errorMessage = error ?? validationError;
  const fiatText = formatFiat(currentValue, fiatRate, fiatCurrency, locale);
  const showHelper = helperText !== undefined && errorMessage === null;

  const describedBy =
    [
      showHelper ? helperId : null,
      fiatText !== null ? fiatId : null,
      errorMessage !== null ? errorId : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  function commit(next: string): void {
    if (!isControlled) setUncontrolledValue(next);
    onChange?.(next);
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const next = event.target.value;
    if (isValidCandidate(next, maxDecimals)) {
      commit(next);
      return;
    }
    // Put the field back the way it was, keeping the cursor where it
    // was, so a blocked character never sticks in the DOM value.
    const input = event.target;
    const cursor = input.selectionStart;
    input.value = currentValue;
    if (cursor !== null) {
      const restored = Math.min(cursor, currentValue.length);
      input.setSelectionRange(restored, restored);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'e' || event.key === 'E' || event.key === '+' || event.key === '-') {
      event.preventDefault();
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>): void {
    const pasted = event.clipboardData.getData('text');
    // Scientific notation and signed values are blocked outright, the
    // same as typing them. Currency symbols, spaces and thousands
    // separators are stripped so a copied balance still pastes cleanly.
    if (/[a-zA-Z+-]/.test(pasted)) {
      event.preventDefault();
      return;
    }
    let cleaned = '';
    let seenDot = false;
    for (const char of pasted) {
      if (char >= '0' && char <= '9') {
        cleaned += char;
      } else if (char === '.' && !seenDot && maxDecimals > 0) {
        cleaned += char;
        seenDot = true;
      }
    }
    if (cleaned === '' || cleaned === '.') {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    const input = event.currentTarget;
    const start = input.selectionStart ?? currentValue.length;
    const end = input.selectionEnd ?? currentValue.length;
    const merged = currentValue.slice(0, start) + cleaned + currentValue.slice(end);
    const fitted = fitToDecimals(merged, maxDecimals);
    if (fitted === null) return;
    commit(fitted);
    const cursor = Math.min(start + cleaned.length, fitted.length);
    queueMicrotask(() => {
      if (document.activeElement === input) input.setSelectionRange(cursor, cursor);
    });
  }

  function handleMaxClick(): void {
    if (fittedMax === null) return;
    commit(fittedMax);
    inputRef.current?.focus();
  }

  const atMax = fittedMax !== null && compareDecimals(currentValue, fittedMax) === 0;
  const labelText = label ?? (assetCode ? `Amount in ${assetCode}` : 'Amount');
  const defaultPlaceholder = maxDecimals === 0 ? '0' : `0.${'0'.repeat(Math.min(maxDecimals, 7))}`;

  const assetBadge = assetCode ? (
    <span className="loom-amount-asset">
      <AssetBadge
        assetCode={assetCode}
        size="sm"
        {...(assetIssuer ? { issuer: assetIssuer } : {})}
        {...(assetIconUrl ? { iconUrl: assetIconUrl } : {})}
      />
    </span>
  ) : null;

  return (
    <div className={`loom-amount-input ${className}`.trim()}>
      <label className="loom-amount-label" htmlFor={inputId}>
        {labelText}
        {required && (
          <span className="loom-amount-required" aria-hidden="true">
            {' *'}
          </span>
        )}
      </label>
      <div
        className={[
          'loom-amount-field',
          errorMessage !== null ? 'loom-amount-field--invalid' : '',
          disabled ? 'loom-amount-field--disabled' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {assetPosition === 'prefix' && assetBadge}
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          className="loom-amount-control"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder ?? defaultPlaceholder}
          value={currentValue}
          disabled={disabled}
          required={required}
          aria-invalid={errorMessage !== null}
          aria-describedby={describedBy}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
        />
        {fittedMax !== null && (
          <button
            type="button"
            className="loom-amount-max"
            aria-label="Use maximum amount"
            disabled={disabled || atMax}
            onClick={handleMaxClick}
          >
            Max
          </button>
        )}
        {assetPosition === 'suffix' && assetBadge}
      </div>
      {fiatText !== null && (
        <p className="loom-amount-fiat" id={fiatId}>
          {`≈ ${fiatText}`}
        </p>
      )}
      {showHelper && (
        <p className="loom-amount-helper" id={helperId}>
          {helperText}
        </p>
      )}
      {errorMessage !== null && (
        <p className="loom-amount-error" id={errorId} role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
