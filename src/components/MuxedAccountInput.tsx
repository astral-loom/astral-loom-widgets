import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Account, MuxedAccount, StrKey } from '@stellar/stellar-sdk';
import { CopyButton } from '../primitives';
import './MuxedAccountInput.css';

export type MuxedAccountMode = 'encode' | 'decode';

export interface MuxedAccountValue {
  /** SEP-0023 muxed address (`M...`) */
  muxedAddress: string;
  /** Base Ed25519 account (`G...`) the muxed address points at */
  baseAccount: string;
  /** Muxed ID as a decimal string, since uint64 does not fit in a JS number */
  id: string;
}

export interface MuxedAccountInputProps {
  /** Called with the derived value whenever the current input is valid */
  onChange?: (value: MuxedAccountValue) => void;
  /** Tab shown first (default: 'encode') */
  defaultMode?: MuxedAccountMode;
  /** Starting base account for the Encode tab */
  initialBaseAccount?: string;
  /** Starting muxed ID for the Encode tab, as a decimal string */
  initialId?: string;
  /** Starting muxed address for the Decode tab */
  initialMuxedAddress?: string;
  /** Disable the tabs, inputs, and copy buttons */
  disabled?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

const MAX_UINT64 = 18446744073709551615n;
const MODES: MuxedAccountMode[] = ['encode', 'decode'];

interface FieldErrors {
  baseAccount?: string;
  id?: string;
  muxedAddress?: string;
}

function parseId(raw: string): { id: string } | { error: string } {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { error: 'ID must be a whole number between 0 and 18446744073709551615.' };
  }
  const value = BigInt(trimmed);
  if (value > MAX_UINT64) {
    return { error: 'ID is out of range. The largest uint64 ID is 18446744073709551615.' };
  }
  return { id: value.toString() };
}

function encodeMuxed(baseAccount: string, id: string): MuxedAccountValue {
  const muxed = new MuxedAccount(new Account(baseAccount, '0'), id);
  return { muxedAddress: muxed.accountId(), baseAccount, id: muxed.id() };
}

function decodeMuxed(muxedAddress: string): MuxedAccountValue {
  const muxed = MuxedAccount.fromAddress(muxedAddress, '0');
  return {
    muxedAddress: muxed.accountId(),
    baseAccount: muxed.baseAccount().accountId(),
    id: muxed.id(),
  };
}

/**
 * Interactive SEP-0023 builder and decoder. Encode turns a base `G...`
 * account plus a uint64 ID into an `M...` muxed address, Decode splits an
 * `M...` address back into its base account and ID.
 */
export function MuxedAccountInput({
  onChange,
  defaultMode = 'encode',
  initialBaseAccount = '',
  initialId = '',
  initialMuxedAddress = '',
  disabled = false,
  className = '',
}: MuxedAccountInputProps): React.ReactElement {
  const [mode, setMode] = useState<MuxedAccountMode>(defaultMode);
  const [baseAccount, setBaseAccount] = useState(initialBaseAccount);
  const [id, setId] = useState(initialId);
  const [muxedAddress, setMuxedAddress] = useState(initialMuxedAddress);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastEmittedRef = useRef<string | null>(null);
  const uid = useId().replace(/:/g, '');

  const { value, errors } = useMemo((): {
    value: MuxedAccountValue | null;
    errors: FieldErrors;
  } => {
    if (mode === 'encode') {
      const base = baseAccount.trim();
      const fieldErrors: FieldErrors = {};
      if (base && !StrKey.isValidEd25519PublicKey(base)) {
        fieldErrors.baseAccount =
          'Base account must be a valid Stellar public key: 56 characters starting with G, with a valid checksum.';
      }
      let parsedId: string | null = null;
      if (id.trim()) {
        const parsed = parseId(id);
        if ('error' in parsed) {
          fieldErrors.id = parsed.error;
        } else {
          parsedId = parsed.id;
        }
      }
      if (base && parsedId !== null && !fieldErrors.baseAccount) {
        return { value: encodeMuxed(base, parsedId), errors: fieldErrors };
      }
      return { value: null, errors: fieldErrors };
    }

    const muxed = muxedAddress.trim();
    if (!muxed) {
      return { value: null, errors: {} };
    }
    if (!StrKey.isValidMed25519PublicKey(muxed)) {
      return {
        value: null,
        errors: {
          muxedAddress:
            'Muxed address must be a valid SEP-0023 address: 69 characters starting with M, with a valid checksum.',
        },
      };
    }
    return { value: decodeMuxed(muxed), errors: {} };
  }, [mode, baseAccount, id, muxedAddress]);

  useEffect(() => {
    if (!value) return;
    const key = `${value.muxedAddress}|${value.baseAccount}|${value.id}`;
    if (lastEmittedRef.current === key) return;
    lastEmittedRef.current = key;
    onChange?.(value);
  }, [value, onChange]);

  const selectMode = (next: MuxedAccountMode, focusTab = false) => {
    if (disabled) return;
    if (next !== mode && value) {
      // Carry the current result across so switching tabs keeps the same account.
      if (next === 'decode') {
        setMuxedAddress(value.muxedAddress);
      } else {
        setBaseAccount(value.baseAccount);
        setId(value.id);
      }
    }
    setMode(next);
    if (focusTab) {
      tabRefs.current[MODES.indexOf(next)]?.focus();
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const current = MODES.indexOf(mode);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (current + 1) % MODES.length;
    if (event.key === 'ArrowLeft') nextIndex = (current - 1 + MODES.length) % MODES.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = MODES.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = MODES[nextIndex];
    if (next) selectMode(next, true);
  };

  const baseId = `${uid}-base-account`;
  const muxedIdField = `${uid}-muxed-id`;
  const muxedAddressField = `${uid}-muxed-address`;

  return (
    <div className={`loom-muxed-input ${className}`.trim()}>
      <h3 className="loom-muxed-title">Muxed account</h3>

      <div className="loom-muxed-tabs" role="tablist" aria-label="Muxed account mode">
        {MODES.map((tabMode, index) => (
          <button
            key={tabMode}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${uid}-tab-${tabMode}`}
            aria-selected={mode === tabMode}
            aria-controls={`${uid}-panel-${tabMode}`}
            tabIndex={mode === tabMode ? 0 : -1}
            disabled={disabled}
            className={`loom-muxed-tab${mode === tabMode ? ' loom-muxed-tab--active' : ''}`}
            onClick={() => selectMode(tabMode)}
            onKeyDown={handleTabKeyDown}
          >
            {tabMode === 'encode' ? 'Encode' : 'Decode'}
          </button>
        ))}
      </div>

      {mode === 'encode' ? (
        <div
          role="tabpanel"
          id={`${uid}-panel-encode`}
          aria-labelledby={`${uid}-tab-encode`}
          className="loom-muxed-panel"
        >
          <div className="loom-muxed-field">
            <label htmlFor={baseId}>Base account (G...)</label>
            <input
              id={baseId}
              className="loom-muxed-text-input"
              type="text"
              value={baseAccount}
              disabled={disabled}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="G..."
              aria-invalid={errors.baseAccount ? true : undefined}
              aria-describedby={errors.baseAccount ? `${baseId}-error` : undefined}
              onChange={(event) => setBaseAccount(event.target.value)}
            />
            {errors.baseAccount && (
              <p className="loom-muxed-error" role="alert" id={`${baseId}-error`}>
                {errors.baseAccount}
              </p>
            )}
          </div>

          <div className="loom-muxed-field">
            <label htmlFor={muxedIdField}>Muxed ID</label>
            <input
              id={muxedIdField}
              className="loom-muxed-text-input"
              type="text"
              inputMode="numeric"
              value={id}
              disabled={disabled}
              autoComplete="off"
              spellCheck={false}
              placeholder="0"
              aria-invalid={errors.id ? true : undefined}
              aria-describedby={errors.id ? `${muxedIdField}-error` : `${muxedIdField}-hint`}
              onChange={(event) => setId(event.target.value)}
            />
            {errors.id ? (
              <p className="loom-muxed-error" role="alert" id={`${muxedIdField}-error`}>
                {errors.id}
              </p>
            ) : (
              <p className="loom-muxed-hint" id={`${muxedIdField}-hint`}>
                Whole number from 0 to 18446744073709551615.
              </p>
            )}
          </div>

          {value && (
            <div className="loom-muxed-output">
              <span className="loom-muxed-output-label">Muxed address</span>
              <div className="loom-muxed-output-row">
                <code className="loom-muxed-output-value">{value.muxedAddress}</code>
                <CopyButton
                  value={value.muxedAddress}
                  className="loom-muxed-copy-btn"
                  ariaLabel="Copy muxed address"
                  disabled={disabled}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          role="tabpanel"
          id={`${uid}-panel-decode`}
          aria-labelledby={`${uid}-tab-decode`}
          className="loom-muxed-panel"
        >
          <div className="loom-muxed-field">
            <label htmlFor={muxedAddressField}>Muxed address (M...)</label>
            <input
              id={muxedAddressField}
              className="loom-muxed-text-input"
              type="text"
              value={muxedAddress}
              disabled={disabled}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="M..."
              aria-invalid={errors.muxedAddress ? true : undefined}
              aria-describedby={errors.muxedAddress ? `${muxedAddressField}-error` : undefined}
              onChange={(event) => setMuxedAddress(event.target.value)}
            />
            {errors.muxedAddress && (
              <p className="loom-muxed-error" role="alert" id={`${muxedAddressField}-error`}>
                {errors.muxedAddress}
              </p>
            )}
          </div>

          {value && (
            <div className="loom-muxed-output">
              <span className="loom-muxed-output-label">Base account</span>
              <div className="loom-muxed-output-row">
                <code className="loom-muxed-output-value">{value.baseAccount}</code>
                <CopyButton
                  value={value.baseAccount}
                  className="loom-muxed-copy-btn"
                  ariaLabel="Copy base account"
                  disabled={disabled}
                />
              </div>
              <span className="loom-muxed-output-label">Muxed ID</span>
              <div className="loom-muxed-output-row">
                <code className="loom-muxed-output-value">{value.id}</code>
                <CopyButton
                  value={value.id}
                  className="loom-muxed-copy-btn"
                  ariaLabel="Copy muxed ID"
                  disabled={disabled}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
