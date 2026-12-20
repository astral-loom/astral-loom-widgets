import React, { useId, useRef } from 'react';
import { NETWORK_PRESETS, NetworkName } from '../network';
import './NetworkSelector.css';

export interface NetworkSelectorProps {
  value: NetworkName;
  onChange: (network: NetworkName) => void;
  networks?: NetworkName[];
  variant?: 'select' | 'segmented';
  showPassphraseTooltip?: boolean;
  disabled?: boolean;
  className?: string;
}
const LABELS: Record<NetworkName, string> = {
  mainnet: 'Mainnet',
  testnet: 'Testnet',
  futurenet: 'Futurenet',
};

export function NetworkSelector({
  value,
  onChange,
  networks = ['mainnet', 'testnet', 'futurenet'],
  variant = 'select',
  showPassphraseTooltip = false,
  disabled = false,
  className = '',
}: NetworkSelectorProps): React.ReactElement {
  const id = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const available: NetworkName[] = networks.length ? networks : ['testnet'];
  const selected: NetworkName = available.includes(value) ? value : available[0]!;
  const selectNetwork = (network: NetworkName) => {
    if (!disabled && available.includes(network)) onChange(network);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const current = available.indexOf(selected);
    let next: number;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown')
      next = (current + 1) % available.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
      next = (current - 1 + available.length) % available.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = available.length - 1;
    else return;
    event.preventDefault();
    const network = available[next];
    if (network) {
      selectNetwork(network);
      buttons.current[next]?.focus();
    }
  };
  if (variant === 'select')
    return (
      <label
        className={`loom-network-selector loom-network-selector-select ${className}`.trim()}
        htmlFor={id}
      >
        <span className="loom-network-selector-label">Network</span>
        <select
          id={id}
          value={selected}
          disabled={disabled}
          onChange={(event) => selectNetwork(event.target.value as NetworkName)}
        >
          {available.map((network) => (
            <option key={network} value={network}>
              {LABELS[network]}
              {network === 'mainnet' ? ' · Production' : ' · Test network'}
            </option>
          ))}
        </select>
        {showPassphraseTooltip && (
          <span
            className="loom-network-passphrase"
            title={NETWORK_PRESETS[selected].networkPassphrase}
          >
            Network passphrase
          </span>
        )}
      </label>
    );
  return (
    <div className={`loom-network-selector loom-network-selector-segmented ${className}`.trim()}>
      <span className="loom-network-selector-label" id={`${id}-label`}>
        Network
      </span>
      <div
        className="loom-network-options"
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-disabled={disabled}
        onKeyDown={handleKeyDown}
      >
        {available.map((network, index) => (
          <button
            key={network}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected === network}
            aria-label={
              network === 'mainnet'
                ? 'Mainnet, production network'
                : `${LABELS[network]}, test network`
            }
            title={showPassphraseTooltip ? NETWORK_PRESETS[network].networkPassphrase : undefined}
            disabled={disabled}
            tabIndex={selected === network ? 0 : -1}
            className={selected === network ? 'is-selected' : ''}
            onClick={() => selectNetwork(network)}
          >
            <span className={`loom-network-dot loom-network-dot-${network}`} aria-hidden="true" />
            {LABELS[network]}
            {network === 'mainnet' && <span className="loom-network-safety">Production</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
