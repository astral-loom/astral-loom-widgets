import React, { useEffect, useState } from 'react';
import type { NetworkName } from '../network';
import './NetworkBanner.css';

export interface NetworkBannerProps {
  /** The network this app is configured to use. */
  appNetwork: NetworkName;
  /** The network the connected wallet is on, if a wallet is connected. */
  walletNetwork?: NetworkName | null;
  /**
   * Whether the informational (testnet/futurenet) banner can be dismissed.
   * Defaults to `false` so network context stays visible unless the app
   * explicitly opts in. This alone never makes a mismatch banner dismissible;
   * see `allowDismissMismatch`.
   */
  dismissible?: boolean;
  /**
   * Explicitly allow dismissing an active network-mismatch banner.
   * Defaults to `false`: a mismatch is a blocking, high-priority warning and
   * stays visible until the networks align. Setting this to `true` is the
   * explicit opt-in that enables the dismiss button for a mismatch.
   */
  allowDismissMismatch?: boolean;
  /**
   * Called when the user activates the "Switch network" action on a mismatch
   * banner. The action is only rendered when this callback is provided; the
   * banner itself never switches networks.
   */
  onSwitchNetwork?: () => void;
  /** Optional extra CSS class. */
  className?: string;
}

const NETWORK_DISPLAY_NAMES: Record<NetworkName, string> = {
  mainnet: 'Mainnet',
  testnet: 'Testnet',
  futurenet: 'Futurenet',
};

/**
 * Warns about Stellar network state.
 *
 * - Wallet connected to a different network than the app: a prominent
 *   `role="alert"` mismatch banner, with an optional switch action.
 * - App on testnet/futurenet with no mismatch: a gentle `role="status"`
 *   informational banner so users know assets have no real-world value.
 * - App on mainnet with the wallet aligned (or no wallet connected):
 *   renders nothing.
 *
 * Dismissal is opt-in (`dismissible`, default `false`) and an active
 * mismatch additionally requires `allowDismissMismatch`. Dismissed state
 * resets whenever either network changes, so a new network situation is
 * always surfaced again.
 */
export function NetworkBanner({
  appNetwork,
  walletNetwork,
  dismissible = false,
  allowDismissMismatch = false,
  onSwitchNetwork,
  className = '',
}: NetworkBannerProps): React.ReactElement | null {
  const [dismissed, setDismissed] = useState(false);

  // A dismissal only applies to the exact network situation it was made in;
  // any change to either network re-surfaces the banner.
  useEffect(() => {
    setDismissed(false);
  }, [appNetwork, walletNetwork]);

  const isMismatch = walletNetwork != null && walletNetwork !== appNetwork;
  const isInfo = !isMismatch && appNetwork !== 'mainnet';

  if (!isMismatch && !isInfo) {
    return null;
  }
  if (dismissed) {
    return null;
  }

  const appNetworkName = NETWORK_DISPLAY_NAMES[appNetwork];
  // A mismatch is never dismissible via `dismissible` alone; it requires the
  // explicit `allowDismissMismatch` opt-in.
  const canDismiss = isMismatch ? allowDismissMismatch : dismissible;
  const variant = isMismatch ? 'mismatch' : 'info';

  return (
    <div
      role={isMismatch ? 'alert' : 'status'}
      data-variant={variant}
      className={`loom-network-banner loom-network-banner-${variant} ${className}`.trim()}
    >
      <svg
        className="loom-network-banner-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {isMismatch ? (
          <>
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </>
        )}
      </svg>
      <div className="loom-network-banner-content">
        {isMismatch && walletNetwork != null ? (
          <>
            <strong className="loom-network-banner-title">Network mismatch</strong>
            <span className="loom-network-banner-message">
              Your wallet is connected to {NETWORK_DISPLAY_NAMES[walletNetwork]}, but this app uses{' '}
              {appNetworkName}. Switch your wallet to {appNetworkName} to continue.
            </span>
          </>
        ) : (
          <>
            <strong className="loom-network-banner-title">You&rsquo;re on {appNetworkName}</strong>
            <span className="loom-network-banner-message">
              {appNetwork === 'futurenet'
                ? 'This app is running on Stellar Futurenet, an experimental network. Assets here have no real-world value.'
                : 'This app is running on Stellar Testnet. Assets here have no real-world value.'}
            </span>
          </>
        )}
      </div>
      {(isMismatch && onSwitchNetwork) || canDismiss ? (
        <div className="loom-network-banner-actions">
          {isMismatch && onSwitchNetwork && (
            <button
              type="button"
              className="loom-network-banner-switch"
              aria-label={`Switch network to ${appNetworkName}`}
              onClick={onSwitchNetwork}
            >
              Switch network
            </button>
          )}
          {canDismiss && (
            <button
              type="button"
              className="loom-network-banner-dismiss"
              aria-label="Dismiss network banner"
              onClick={() => setDismissed(true)}
            >
              <span aria-hidden="true">&times;</span>
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
