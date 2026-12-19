import React, { useEffect, useId, useRef, useState } from 'react';
import { hash } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import './StellarPassphraseBadge.css';

export interface StellarPassphraseBadgeProps {
  /** Built-in network preset the widget is configured for. */
  network: NetworkName;
  /** Custom network passphrase override (local standalone nodes, private chains). */
  customPassphrase?: string;
  /** Custom Horizon endpoint override. */
  horizonUrl?: string;
  /** Custom Soroban RPC endpoint override. */
  rpcUrl?: string;
  /** Open the details popover on first paint (default: `false`). */
  showDetailsPopover?: boolean;
  /** Optional extra CSS class. */
  className?: string;
}

interface ResolvedConfig {
  passphrase: string;
  horizonUrl: string;
  rpcUrl: string;
  customPassphrase: boolean;
  customHorizon: boolean;
  customRpc: boolean;
}

/**
 * SHA-256 of the network passphrase, hex encoded. This is the value Stellar
 * signs transactions against (the "network ID"), so seeing it is the fastest
 * way to confirm you are pointed at the network you think you are.
 */
export function computeNetworkId(passphrase: string): string {
  const digest = hash(new TextEncoder().encode(passphrase));
  return Array.from(digest)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** First 8 and last 4 hex characters, e.g. `cee0302d...d472`. */
export function truncateNetworkId(networkId: string): string {
  if (networkId.length <= 16) return networkId;
  return `${networkId.slice(0, 8)}...${networkId.slice(-4)}`;
}

function resolveConfig(
  network: NetworkName,
  customPassphrase?: string,
  horizonUrl?: string,
  rpcUrl?: string,
): ResolvedConfig {
  const preset = NETWORK_PRESETS[network];
  const trimmedPassphrase = customPassphrase?.trim();
  const trimmedHorizon = horizonUrl?.trim();
  const trimmedRpc = rpcUrl?.trim();

  return {
    passphrase: trimmedPassphrase || preset.networkPassphrase,
    horizonUrl: trimmedHorizon || preset.horizonUrl,
    rpcUrl: trimmedRpc || preset.rpcUrl,
    customPassphrase: Boolean(trimmedPassphrase) && trimmedPassphrase !== preset.networkPassphrase,
    customHorizon: Boolean(trimmedHorizon) && trimmedHorizon !== preset.horizonUrl,
    customRpc: Boolean(trimmedRpc) && trimmedRpc !== preset.rpcUrl,
  };
}

function useCopyToClipboard(): [string | null, (value: string) => Promise<void>] {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async (value: string) => {
    // Guarded: `navigator` does not exist during SSR / React Server Components.
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(value);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable or permission denied: leave the label unchanged.
    }
  };

  return [copiedKey, copy];
}

interface CopyRowProps {
  label: string;
  value: string;
  copiedKey: string | null;
  onCopy: (value: string) => Promise<void>;
  monospace?: boolean;
}

function CopyRow({
  label,
  value,
  copiedKey,
  onCopy,
  monospace = false,
}: CopyRowProps): React.ReactElement {
  return (
    <div className="loom-passphrase-row">
      <span className="loom-passphrase-row-label">{label}</span>
      <code
        className={`loom-passphrase-row-value${monospace ? ' loom-passphrase-mono' : ''}`}
        title={value}
      >
        {value}
      </code>
      <button
        type="button"
        className="loom-passphrase-copy"
        onClick={() => void onCopy(value)}
        aria-label={`Copy ${label.toLowerCase()}`}
      >
        {copiedKey === value ? 'Copied!' : 'Copy'}
      </button>
    </div>
  );
}

export function StellarPassphraseBadge({
  network,
  customPassphrase,
  horizonUrl,
  rpcUrl,
  showDetailsPopover = false,
  className = '',
}: StellarPassphraseBadgeProps): React.ReactElement {
  const [open, setOpen] = useState<boolean>(showDetailsPopover);
  const [copiedKey, copy] = useCopyToClipboard();
  const popoverId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  const config = resolveConfig(network, customPassphrase, horizonUrl, rpcUrl);
  const networkId = computeNetworkId(config.passphrase);
  const hasCustomEndpoint = config.customPassphrase || config.customHorizon || config.customRpc;

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const summaryLabel = hasCustomEndpoint
    ? `${network} (custom ${[
        config.customPassphrase ? 'passphrase' : null,
        config.customHorizon ? 'Horizon' : null,
        config.customRpc ? 'RPC' : null,
      ]
        .filter(Boolean)
        .join(' + ')})`
    : network;

  return (
    <div
      className={`loom-passphrase-badge ${className}`.trim()}
      ref={containerRef}
      data-loom-network={network}
      data-loom-custom={hasCustomEndpoint ? 'true' : 'false'}
    >
      <span
        className={`loom-passphrase-dot${
          hasCustomEndpoint ? ' loom-passphrase-dot-custom' : ''
        }`.trim()}
        aria-hidden="true"
      />

      <span className="loom-passphrase-network">{network}</span>

      {hasCustomEndpoint && (
        <span
          className="loom-passphrase-custom-flag"
          title={summaryLabel}
          aria-label="Custom endpoint override in use"
        >
          custom
        </span>
      )}

      <span className="loom-passphrase-id" title={`Network ID: ${networkId}`}>
        <span className="loom-passphrase-id-label">id</span>
        {truncateNetworkId(networkId)}
      </span>

      <button
        type="button"
        className="loom-passphrase-toggle"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? 'Hide details' : 'Details'}
      </button>

      {open && (
        <div
          id={popoverId}
          className="loom-passphrase-popover"
          role="dialog"
          aria-label={`${network} network configuration`}
        >
          <p className="loom-passphrase-popover-title">{summaryLabel}</p>

          {hasCustomEndpoint && (
            <p className="loom-passphrase-warning" role="note">
              This widget is using overridden network settings. Make sure the passphrase matches the
              endpoints below, otherwise signatures will be rejected.
            </p>
          )}

          <CopyRow
            label="Passphrase"
            value={config.passphrase}
            copiedKey={copiedKey}
            onCopy={copy}
          />
          <CopyRow
            label="Network ID"
            value={networkId}
            copiedKey={copiedKey}
            onCopy={copy}
            monospace
          />
          <CopyRow
            label="Horizon"
            value={config.horizonUrl}
            copiedKey={copiedKey}
            onCopy={copy}
            monospace
          />
          <CopyRow
            label="Soroban RPC"
            value={config.rpcUrl}
            copiedKey={copiedKey}
            onCopy={copy}
            monospace
          />
        </div>
      )}
    </div>
  );
}
