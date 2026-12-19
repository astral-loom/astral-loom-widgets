import React, { useEffect, useId, useMemo, useRef } from 'react';
import './MemoInput.css';

export type MemoType = 'none' | 'text' | 'id' | 'hash' | 'return';

export interface MemoInputValue {
  type: MemoType;
  value: string;
}

export interface MemoValidationResult {
  isValid: boolean;
  error: string | null;
  byteLength: number;
}

export interface MemoInputProps {
  value: MemoInputValue;
  onChange: (next: MemoInputValue) => void;
  allowedTypes?: MemoType[];
  required?: boolean;
  onValidationChange?: (isValid: boolean) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export const MEMO_TEXT_MAX_BYTES = 28;
export const MEMO_ID_MAX = 18446744073709551615n;

const ALL_MEMO_TYPES: MemoType[] = ['none', 'text', 'id', 'hash', 'return'];
const MEMO_TYPE_LABELS: Record<MemoType, string> = {
  none: 'None',
  text: 'Text (UTF-8)',
  id: 'ID (uint64)',
  hash: 'Hash (32-byte hex)',
  return: 'Return (32-byte hex)',
};

const MEMO_PLACEHOLDERS: Record<Exclude<MemoType, 'none'>, string> = {
  text: 'Enter memo text (max 28 UTF-8 bytes)',
  id: '0 to 18446744073709551615',
  hash: '64 hex characters (32 bytes)',
  return: '64 hex characters (32 bytes)',
};

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const DIGITS_ONLY_REGEX = /^\d+$/;

export function getUtf8ByteLength(input: string): number {
  return new TextEncoder().encode(input).length;
}

export function validateMemo(
  memo: MemoInputValue,
  options: { allowedTypes?: MemoType[]; required?: boolean } = {},
): MemoValidationResult {
  const { allowedTypes = ALL_MEMO_TYPES, required = false } = options;
  const byteLength = memo.type === 'text' ? getUtf8ByteLength(memo.value) : 0;

  if (!allowedTypes.includes(memo.type)) {
    return {
      isValid: false,
      error: `Memo type "${memo.type}" is not allowed.`,
      byteLength,
    };
  }

  if (memo.type === 'none') {
    if (required) {
      return {
        isValid: false,
        error: 'A memo is required for this transaction.',
        byteLength: 0,
      };
    }
    return { isValid: true, error: null, byteLength: 0 };
  }

  if (memo.type === 'text') {
    if (required && memo.value.length === 0) {
      return {
        isValid: false,
        error: 'Memo text is required.',
        byteLength,
      };
    }
    if (byteLength > MEMO_TEXT_MAX_BYTES) {
      return {
        isValid: false,
        error: `Memo text exceeds Stellar's 28-byte UTF-8 limit (${byteLength} / ${MEMO_TEXT_MAX_BYTES} bytes).`,
        byteLength,
      };
    }
    return { isValid: true, error: null, byteLength };
  }

  if (memo.type === 'id') {
    if (memo.value.length === 0) {
      return {
        isValid: false,
        error: 'Memo ID must be an unsigned 64-bit integer.',
        byteLength: 0,
      };
    }
    if (!DIGITS_ONLY_REGEX.test(memo.value)) {
      return {
        isValid: false,
        error: 'Memo ID must contain digits only (0 to 18446744073709551615).',
        byteLength: 0,
      };
    }
    if (BigInt(memo.value) > MEMO_ID_MAX) {
      return {
        isValid: false,
        error: `Memo ID exceeds uint64 maximum (${MEMO_ID_MAX.toString()}).`,
        byteLength: 0,
      };
    }
    return { isValid: true, error: null, byteLength: 0 };
  }

  // hash or return
  const kindLabel = memo.type === 'hash' ? 'Memo hash' : 'Return memo hash';
  if (!HEX_64_REGEX.test(memo.value)) {
    return {
      isValid: false,
      error: `${kindLabel} must be exactly 64 hexadecimal characters (32 bytes).`,
      byteLength: 0,
    };
  }
  return { isValid: true, error: null, byteLength: 0 };
}

export function MemoInput({
  value,
  onChange,
  allowedTypes = ALL_MEMO_TYPES,
  required = false,
  onValidationChange,
  label = 'Stellar Memo',
  disabled = false,
  className = '',
}: MemoInputProps): React.ReactElement {
  const selectId = useId();
  const inputId = useId();
  const counterId = useId();
  const errorId = useId();

  const availableTypes = useMemo(() => {
    const filtered = allowedTypes.filter((t) => ALL_MEMO_TYPES.includes(t));
    return filtered.length > 0 ? filtered : ALL_MEMO_TYPES;
  }, [allowedTypes]);

  const validation = useMemo(
    () => validateMemo(value, { allowedTypes: availableTypes, required }),
    [value, availableTypes, required],
  );

  const onValidationChangeRef = useRef(onValidationChange);
  onValidationChangeRef.current = onValidationChange;

  useEffect(() => {
    onValidationChangeRef.current?.(validation.isValid);
  }, [validation.isValid]);

  const handleTypeChange = (nextType: MemoType) => {
    onChange({
      type: nextType,
      value: nextType === 'none' ? '' : value.type === nextType ? value.value : '',
    });
  };

  const handleValueChange = (nextVal: string) => {
    onChange({ type: value.type, value: nextVal });
  };

  const describedByIds: string[] = [];
  if (value.type === 'text') describedByIds.push(counterId);
  if (validation.error) describedByIds.push(errorId);
  const describedBy = describedByIds.length > 0 ? describedByIds.join(' ') : undefined;

  const isOverByteLimit = value.type === 'text' && validation.byteLength > MEMO_TEXT_MAX_BYTES;

  return (
    <div className={`loom-memo-input ${className}`.trim()}>
      <div className="loom-memo-header">
        <label htmlFor={selectId} className="loom-memo-label">
          {label}
          {required && (
            <span className="loom-memo-required" aria-hidden="true">
              {' '}
              *
            </span>
          )}
        </label>
        {value.type === 'text' && (
          <span
            id={counterId}
            className={`loom-memo-counter ${isOverByteLimit ? 'loom-memo-counter--over' : ''}`.trim()}
            aria-live="polite"
          >
            {validation.byteLength} / {MEMO_TEXT_MAX_BYTES} bytes
          </span>
        )}
      </div>

      <div className="loom-memo-controls">
        <select
          id={selectId}
          className="loom-memo-select"
          value={value.type}
          onChange={(e) => handleTypeChange(e.target.value as MemoType)}
          disabled={disabled}
          aria-invalid={value.type === 'none' && validation.error ? 'true' : 'false'}
          aria-describedby={value.type === 'none' && validation.error ? errorId : undefined}
        >
          {availableTypes.map((memoType) => (
            <option key={memoType} value={memoType}>
              {MEMO_TYPE_LABELS[memoType]}
            </option>
          ))}
        </select>

        {value.type !== 'none' && (
          <input
            id={inputId}
            type="text"
            className={`loom-memo-field ${validation.error ? 'loom-memo-field--invalid' : ''}`.trim()}
            value={value.value}
            onChange={(e) => handleValueChange(e.target.value)}
            placeholder={MEMO_PLACEHOLDERS[value.type]}
            disabled={disabled}
            required={required}
            inputMode={value.type === 'id' ? 'numeric' : 'text'}
            spellCheck={value.type === 'text'}
            autoComplete="off"
            aria-label={`${label} value`}
            aria-invalid={validation.error ? 'true' : 'false'}
            aria-describedby={describedBy}
          />
        )}
      </div>

      {validation.error && (
        <p id={errorId} role="alert" className="loom-memo-error">
          {validation.error}
        </p>
      )}
    </div>
  );
}
