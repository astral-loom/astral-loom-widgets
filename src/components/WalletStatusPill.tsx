import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { StatusBadge, TruncatedKey } from '../primitives';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import './WalletStatusPill.css';

export interface WalletStatusPillProps {
  /** Connected Stellar Ed25519 public key */
  publicKey: string;
  /** Active Stellar network (default: 'testnet') */
  network?: NetworkName;
  /** Controlled XLM balance string (e.g. "125.50" or "125.5000000") */
  xlmBalance?: string;
  /** Fetch live native XLM balance from Horizon when xlmBalance is not provided */
  fetchBalance?: boolean;
  /** Optional custom Horizon URL used when fetchBalance is true */
  horizonUrl?: string;
  /** Called when the user selects Disconnect from the menu */
  onDisconnect?: () => void;
  /** Optional callback to switch networks from the dropdown menu */
  onSwitchNetwork?: (network: NetworkName) => void;
  /** Optional extra CSS class */
  className?: string;
}

const NETWORK_OPTIONS: NetworkName[] = ['mainnet', 'testnet', 'futurenet'];

function stellarExpertUrl(publicKey: string, network: NetworkName): string {
  const segment = network === 'mainnet' ? 'public' : network;
  return `https://stellar.expert/explorer/${segment}/account/${encodeURIComponent(publicKey)}`;
}

function formatXlmBalance(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return raw;
  }
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function hashKey(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function WalletIdenticon({ publicKey }: { publicKey: string }): React.ReactElement {
  const { hue, cells } = useMemo(() => {
    const h = hashKey(publicKey || 'stellar');
    const generatedHue = h % 360;
    const grid: boolean[] = [];
    // 5x5 symmetric grid (3 columns mirrored)
    let bits = h;
    for (let row = 0; row < 5; row += 1) {
      const rowBits: boolean[] = [];
      for (let col = 0; col < 3; col += 1) {
        bits = Math.imul(bits ^ (row * 31 + col * 17), 1664525) + 1013904223;
        rowBits.push(((bits >>> 24) & 1) === 1);
      }
      const c0 = rowBits[0] ?? false;
      const c1 = rowBits[1] ?? false;
      const c2 = rowBits[2] ?? false;
      grid.push(c0, c1, c2, c1, c0);
    }
    return { hue: generatedHue, cells: grid };
  }, [publicKey]);

  const bg = `hsl(${hue}, 65%, 90%)`;
  const fg = `hsl(${hue}, 65%, 42%)`;

  return (
    <svg
      className="loom-wallet-pill-avatar"
      viewBox="0 0 25 25"
      width="20"
      height="20"
      aria-hidden="true"
    >
      <rect width="25" height="25" rx="12.5" fill={bg} />
      {cells.map((filled, idx) => {
        if (!filled) return null;
        const x = (idx % 5) * 3 + 5;
        const y = Math.floor(idx / 5) * 3 + 5;
        return <rect key={idx} x={x} y={y} width="3" height="3" rx="0.5" fill={fg} />;
      })}
    </svg>
  );
}

export function WalletStatusPill({
  publicKey,
  network = 'testnet',
  xlmBalance,
  fetchBalance = false,
  horizonUrl,
  onDisconnect,
  onSwitchNetwork,
  className = '',
}: WalletStatusPillProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fetchedBalance, setFetchedBalance] = useState<string | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);

  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const shouldFetch = fetchBalance && xlmBalance === undefined;

  useEffect(() => {
    if (!shouldFetch) {
      setFetchedBalance(null);
      setLoadingBalance(false);
      return;
    }

    if (!publicKey || !StrKey.isValidEd25519PublicKey(publicKey)) {
      setFetchedBalance(null);
      setLoadingBalance(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function loadNativeBalance() {
      setLoadingBalance(true);
      try {
        const url = horizonUrl || NETWORK_PRESETS[network].horizonUrl;
        const server = new Horizon.Server(url);
        cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(
          () => server.accounts().accountId(publicKey).call(),
          { signal },
        );
        if (!signal.aborted) {
          const native = account.balances.find((b) => b.asset_type === 'native');
          setFetchedBalance(native ? native.balance : '0');
        }
      } catch {
        if (!signal.aborted) {
          setFetchedBalance(null);
        }
      } finally {
        if (!signal.aborted) {
          setLoadingBalance(false);
        }
      }
    }

    void loadNativeBalance();

    return () => {
      controller.abort();
    };
  }, [shouldFetch, publicKey, network, horizonUrl]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        closeMenu(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, closeMenu]);

  const getMenuItems = useCallback((): HTMLElement[] => {
    if (!menuRef.current) return [];
    return Array.from(menuRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  }, []);

  useEffect(() => {
    if (!open) return;
    const items = getMenuItems();
    const firstItem = items[0];
    if (firstItem) {
      firstItem.focus();
    }
  }, [open, getMenuItems]);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = getMenuItems();
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIndex =
        currentIndex <= 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
      items[prevIndex]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      closeMenu(false);
    }
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' && !open) {
      event.preventDefault();
      setOpen(true);
    }
  };

  const handleCopyAddress = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(publicKey);
      }
      setCopied(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
      }, 1500);
    } catch {
      setCopied(false);
    }
  };

  const handleDisconnect = () => {
    closeMenu(false);
    onDisconnect?.();
  };

  const handleSwitchNetwork = (target: NetworkName) => {
    closeMenu(true);
    if (target !== network) {
      onSwitchNetwork?.(target);
    }
  };

  const displayedBalance = xlmBalance !== undefined ? xlmBalance : fetchedBalance;
  const networkVariant = network === 'mainnet' ? 'success' : 'accent';

  return (
    <div ref={containerRef} className={`loom-wallet-pill ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        className="loom-wallet-pill-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
      >
        <StatusBadge variant={networkVariant} className="loom-wallet-pill-network">
          <span className="loom-wallet-pill-dot" aria-hidden="true" />
          {network}
        </StatusBadge>

        {loadingBalance && (
          <span className="loom-wallet-pill-balance loom-wallet-pill-balance--loading">
            ... XLM
          </span>
        )}
        {!loadingBalance && displayedBalance !== null && (
          <span className="loom-wallet-pill-balance">{formatXlmBalance(displayedBalance)} XLM</span>
        )}

        <span className="loom-wallet-pill-identity">
          <WalletIdenticon publicKey={publicKey} />
          <TruncatedKey value={publicKey} className="loom-wallet-pill-key" />
        </span>

        <span
          className={`loom-wallet-pill-chevron${open ? ' loom-wallet-pill-chevron--open' : ''}`}
          aria-hidden="true"
        >
          ▾
        </span>
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Wallet actions"
          className="loom-wallet-pill-menu"
          onKeyDown={handleMenuKeyDown}
        >
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="loom-wallet-pill-menu-item"
            onClick={() => void handleCopyAddress()}
          >
            {copied ? 'Copied Address' : 'Copy Address'}
          </button>

          <a
            role="menuitem"
            tabIndex={-1}
            className="loom-wallet-pill-menu-item"
            href={stellarExpertUrl(publicKey, network)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => closeMenu(false)}
          >
            View on Stellar Expert
          </a>

          {onSwitchNetwork && (
            <>
              <div className="loom-wallet-pill-menu-divider" role="separator" />
              <div className="loom-wallet-pill-menu-section-label">Network</div>
              {NETWORK_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={`loom-wallet-pill-menu-item${
                    option === network ? ' loom-wallet-pill-menu-item--active' : ''
                  }`}
                  aria-current={option === network ? 'true' : undefined}
                  onClick={() => handleSwitchNetwork(option)}
                >
                  <span>{option}</span>
                  {option === network && (
                    <span className="loom-wallet-pill-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              ))}
            </>
          )}

          <div className="loom-wallet-pill-menu-divider" role="separator" />

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="loom-wallet-pill-menu-item loom-wallet-pill-menu-item--danger"
            onClick={handleDisconnect}
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
