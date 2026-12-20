import React, { useId, useMemo, useRef, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { AssetBadge } from './AssetBadge';
import './AssetSelector.css';

export interface SelectableAsset {
  code: string;
  issuer?: string;
  name?: string;
  balance?: string;
  verified?: boolean;
}
export interface AssetSelectorProps {
  assets: SelectableAsset[];
  value?: SelectableAsset;
  onChange: (asset: SelectableAsset) => void;
  allowCustomAsset?: boolean;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export function AssetSelector({
  assets,
  value,
  onChange,
  allowCustomAsset = false,
  placeholder = 'Search assets…',
  label = 'Select asset',
  disabled = false,
  className = '',
}: AssetSelectorProps): React.ReactElement {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(value ? value.code : '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [customIssuer, setCustomIssuer] = useState('');
  const [customError, setCustomError] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assets.filter(
      (asset) =>
        !q ||
        [asset.code, asset.issuer, asset.name].some((part) => part?.toLowerCase().includes(q)),
    );
  }, [assets, query]);
  const activeId = open && filtered[active] ? `${id}-option-${active}` : undefined;

  const choose = (asset: SelectableAsset) => {
    onChange(asset);
    setQuery(asset.code);
    setOpen(false);
    setCustomError('');
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && filtered[active]) {
      event.preventDefault();
      choose(filtered[active]!);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setCustomError('');
    }
  };
  const addCustom = (event: React.FormEvent) => {
    event.preventDefault();
    const code = query.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,12}$/.test(code)) {
      setCustomError('Asset code must contain 1–12 letters or numbers.');
      return;
    }
    if (!StrKey.isValidEd25519PublicKey(customIssuer.trim())) {
      setCustomError('Enter a valid Stellar issuer public key.');
      return;
    }
    choose({ code, issuer: customIssuer.trim(), verified: false });
    setCustomIssuer('');
  };

  return (
    <div className={`loom-asset-selector ${className}`.trim()}>
      <label htmlFor={id}>{label}</label>
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-listbox`}
        aria-activedescendant={activeId}
        value={query}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <div className="loom-asset-selector-menu">
          <ul id={`${id}-listbox`} role="listbox" aria-label="Available assets">
            {filtered.map((asset, index) => (
              <li
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={value?.code === asset.code && value?.issuer === asset.issuer}
                key={`${asset.code}:${asset.issuer ?? 'native'}`}
                className={index === active ? 'is-active' : ''}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(asset)}
              >
                <AssetBadge assetCode={asset.code} issuer={asset.issuer} size="sm" />
                {asset.name && <span>{asset.name}</span>}
                {asset.balance !== undefined && (
                  <span className="loom-asset-selector-balance">{asset.balance}</span>
                )}
                {asset.verified && <span className="loom-asset-selector-verified">Verified</span>}
              </li>
            ))}
          </ul>
          {filtered.length === 0 && <p role="status">No matching assets found.</p>}
          {allowCustomAsset && (
            <form className="loom-asset-selector-custom" onSubmit={addCustom}>
              <label htmlFor={`${id}-issuer`}>Custom asset issuer</label>
              <input
                id={`${id}-issuer`}
                value={customIssuer}
                onChange={(e) => setCustomIssuer(e.target.value)}
                placeholder="G…"
              />
              <button type="submit" disabled={disabled}>
                Add {query.trim() || 'custom asset'}
              </button>
              {customError && <p role="alert">{customError}</p>}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
