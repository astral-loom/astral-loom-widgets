import React, { useEffect, useId, useRef, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { parseFederationAddress } from './FederationLookup';
import { AddressDisplay } from './AddressDisplay';
import './AddressInput.css';

export type AddressInputType = 'account' | 'contract' | 'muxed';

export interface FederationResolution {
  accountId: string;
  memo?: string;
  memoType?: string;
}

export interface AddressInputProps {
  value?: string;
  onChange?: (value: string) => void;
  allowedTypes?: AddressInputType[];
  resolveFederation?: (addr: string) => Promise<FederationResolution>;
  onResolved?: (result: FederationResolution) => void;
  label?: string;
  disabled?: boolean;
}

const DEFAULT_ALLOWED_TYPES: AddressInputType[] = ['account', 'contract', 'muxed'];
const FEDERATION_DEBOUNCE_MS = 300;

function addressType(value: string): AddressInputType | null {
  if (value.startsWith('G')) return 'account';
  if (value.startsWith('C')) return 'contract';
  if (value.startsWith('M')) return 'muxed';
  return null;
}

function isValidAddress(value: string, type: AddressInputType): boolean {
  if (type === 'account') return StrKey.isValidEd25519PublicKey(value);
  if (type === 'contract') return StrKey.isValidContract(value);
  return StrKey.isValidMed25519PublicKey(value);
}

function validationMessage(value: string, allowedTypes: AddressInputType[]): string | null {
  if (!value) return null;
  const type = addressType(value);
  if (!type) return 'Enter a valid Stellar address with a correct StrKey checksum.';
  if (!allowedTypes.includes(type)) {
    return `${type[0]?.toUpperCase()}${type.slice(1)} addresses are not allowed here.`;
  }
  if (!isValidAddress(value, type)) {
    const typeLabel = type === 'account' ? 'account' : type === 'contract' ? 'contract' : 'muxed';
    return `Invalid ${typeLabel} address. Check the StrKey checksum and address format.`;
  }
  return null;
}

function AccountAvatar({ address }: { address: string }): React.ReactElement {
  return (
    <div className="loom-address-input-preview" aria-label="Valid address preview">
      <AddressDisplay
        address={address}
        label="Address"
        showAvatar
        showCopy={false}
        showExplorerLink={false}
        showQrPopover={false}
      />
    </div>
  );
}

export function AddressInput({
  value,
  onChange,
  allowedTypes = DEFAULT_ALLOWED_TYPES,
  resolveFederation,
  onResolved,
  label = 'Stellar address',
  disabled = false,
}: AddressInputProps): React.ReactElement {
  const [uncontrolledValue, setUncontrolledValue] = useState(value ?? '');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resolved, setResolved] = useState<FederationResolution | null>(null);
  const inputId = useId();
  const requestIdRef = useRef(0);
  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;

  const currentValue = value ?? uncontrolledValue;
  const trimmedValue = currentValue.trim();
  const federationAddress = parseFederationAddress(trimmedValue);
  const keyError = federationAddress
    ? resolveFederation
      ? null
      : 'Federation addresses require a resolveFederation callback.'
    : validationMessage(trimmedValue, allowedTypes);
  const error = lookupError ?? keyError;

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    setLookupError(null);
    setResolved(null);
    setLoading(false);

    if (!federationAddress || !resolveFederation || disabled) return undefined;

    const timeout = setTimeout(() => {
      setLoading(true);
      void resolveFederation(federationAddress.address)
        .then((result) => {
          if (requestId !== requestIdRef.current) return;
          if (!result || !StrKey.isValidEd25519PublicKey(result.accountId)) {
            throw new Error('Federation resolver returned an invalid accountId.');
          }
          setResolved(result);
          onResolvedRef.current?.(result);
        })
        .catch((reason: unknown) => {
          if (requestId !== requestIdRef.current) return;
          setLookupError(reason instanceof Error ? reason.message : 'Federation lookup failed.');
        })
        .finally(() => {
          if (requestId === requestIdRef.current) setLoading(false);
        });
    }, FEDERATION_DEBOUNCE_MS);

    return () => {
      clearTimeout(timeout);
      requestIdRef.current += 1;
    };
  }, [disabled, federationAddress?.address, resolveFederation]);

  const handleChange = (rawValue: string) => {
    const normalized = rawValue.trim();
    requestIdRef.current += 1;
    if (value === undefined) setUncontrolledValue(normalized);
    onChange?.(normalized);
    setLookupError(null);
    setResolved(null);
    setLoading(false);
  };

  const validKeyType = addressType(trimmedValue);
  const validKey =
    validKeyType !== null &&
    allowedTypes.includes(validKeyType) &&
    isValidAddress(trimmedValue, validKeyType)
      ? trimmedValue
      : null;
  const previewAddress = validKey ?? resolved?.accountId;
  const describedBy = error ? `${inputId}-error` : loading ? `${inputId}-loading` : undefined;

  return (
    <div className="loom-address-input">
      <label className="loom-address-input-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="loom-address-input-control">
        <input
          id={inputId}
          className="loom-address-input-field"
          type="text"
          value={currentValue}
          disabled={disabled}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="G..., C..., M..., or name*domain.com"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => handleChange(event.target.value)}
        />
        {loading && (
          <span id={`${inputId}-loading`} className="loom-address-input-loading" role="status">
            <span className="loom-address-input-spinner" aria-hidden="true" />
            Resolving federation address...
          </span>
        )}
      </div>
      {error && (
        <p className="loom-address-input-error" id={`${inputId}-error`} role="alert">
          {error}
        </p>
      )}
      {previewAddress && <AccountAvatar address={previewAddress} />}
    </div>
  );
}
