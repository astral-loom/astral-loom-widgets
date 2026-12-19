import React, { useId, useRef, useState } from 'react';
import type { NetworkName } from '../network';
import { BalanceCard } from './BalanceCard';
import { QRPaymentRequest } from './QRPaymentRequest';
import { TransactionHistory } from './TransactionHistory';
import './PortfolioDashboard.css';

/** One watched account in a `<PortfolioDashboard />`. */
export interface PortfolioAccount {
  /** Stellar public key (`G...`) to watch. */
  publicKey: string;
  /** Optional display name shown in the account switcher. */
  label?: string;
}

export interface PortfolioDashboardProps {
  /** Accounts to switch between. The first one is selected on mount. */
  accounts: PortfolioAccount[];
  /** The network to query (default `testnet`). */
  network?: NetworkName;
  /** Optional custom Horizon URL, overrides the network preset. */
  horizonUrl?: string;
  /** Called after the user switches to another account. */
  onAccountChange?: (account: PortfolioAccount, index: number) => void;
  /** Show the Receive button and its SEP-0007 QR drawer (default `true`). */
  showQrReceive?: boolean;
  /** Optional extra CSS class. */
  className?: string;
}

function truncateKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

function accountName(account: PortfolioAccount): string {
  return account.label?.trim() || truncateKey(account.publicKey);
}

/**
 * Watch-only portfolio dashboard: an account switcher over a responsive grid
 * of `<BalanceCard />`, `<TransactionHistory />` and an optional
 * `<QRPaymentRequest />` receive drawer, all bound to the selected account.
 */
export function PortfolioDashboard({
  accounts,
  network = 'testnet',
  horizonUrl,
  onAccountChange,
  showQrReceive = true,
  className = '',
}: PortfolioDashboardProps): React.ReactElement {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const receiveToggleRef = useRef<HTMLButtonElement>(null);

  const baseId = useId();
  const tabId = (index: number) => `${baseId}-tab-${index}`;
  const panelId = `${baseId}-panel`;
  const drawerId = `${baseId}-receive`;

  if (accounts.length === 0) {
    return (
      <section
        className={`loom-portfolio loom-portfolio--empty ${className}`.trim()}
        aria-label="Portfolio"
      >
        <p className="loom-portfolio-empty">No accounts to display.</p>
      </section>
    );
  }

  // Stay in range if the parent removes accounts.
  const activeIndex = Math.min(selectedIndex, accounts.length - 1);
  const account = accounts[activeIndex]!;
  const name = accountName(account);

  const selectAccount = (index: number) => {
    if (index === activeIndex) return;
    setSelectedIndex(index);
    onAccountChange?.(accounts[index]!, index);
  };

  // Tabs use manual activation: arrow keys move focus, Enter or Space selects.
  // Selecting fetches from Horizon, so following focus would fire a request
  // for every account the user arrows past.
  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = accounts.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = index === last ? 0 : index + 1;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = index === 0 ? last : index - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    tabRefs.current[next]?.focus();
  };

  const closeReceive = () => {
    setReceiveOpen(false);
    receiveToggleRef.current?.focus();
  };

  const handleDrawerKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeReceive();
    }
  };

  return (
    <section className={`loom-portfolio ${className}`.trim()} aria-label="Portfolio">
      <div className="loom-portfolio-header">
        <div className="loom-portfolio-title">
          <h2>Portfolio</h2>
          <span className="loom-portfolio-pill">Watch-only</span>
        </div>
        {showQrReceive && (
          <button
            ref={receiveToggleRef}
            type="button"
            className="loom-portfolio-receive-btn"
            aria-expanded={receiveOpen}
            aria-controls={drawerId}
            onClick={() => setReceiveOpen((open) => !open)}
          >
            {receiveOpen ? 'Hide receive' : 'Receive'}
          </button>
        )}
      </div>

      <div className="loom-portfolio-tabs" role="tablist" aria-label="Accounts">
        {accounts.map((item, index) => {
          const selected = index === activeIndex;
          return (
            <button
              key={`${index}:${item.publicKey}`}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={tabId(index)}
              type="button"
              role="tab"
              className="loom-portfolio-tab"
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              title={item.publicKey}
              onClick={() => selectAccount(index)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <span className="loom-portfolio-tab-name">{accountName(item)}</span>
              {item.label?.trim() && (
                <span className="loom-portfolio-tab-key">{truncateKey(item.publicKey)}</span>
              )}
            </button>
          );
        })}
      </div>

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId(activeIndex)}
        className="loom-portfolio-grid"
      >
        {/*
          Keying the widgets by account remounts them on every switch, so they
          start from a clean loading state and never show the previous
          account's balances or history, even for a frame.
        */}
        <div className="loom-portfolio-side">
          <BalanceCard
            key={account.publicKey}
            publicKey={account.publicKey}
            network={network}
            {...(horizonUrl ? { horizonUrl } : {})}
          />

          {showQrReceive && (
            <section
              id={drawerId}
              className="loom-portfolio-receive"
              aria-label={`Receive to ${name}`}
              hidden={!receiveOpen}
              onKeyDown={handleDrawerKeyDown}
            >
              <div className="loom-portfolio-receive-header">
                <h3>Receive</h3>
                <button
                  type="button"
                  className="loom-portfolio-close-btn"
                  aria-label="Close receive panel"
                  onClick={closeReceive}
                >
                  Close
                </button>
              </div>
              <p className="loom-portfolio-receive-hint">
                Scan to send a payment to <strong>{name}</strong>.
              </p>
              <QRPaymentRequest destination={account.publicKey} size={176} />
            </section>
          )}
        </div>

        <div className="loom-portfolio-history">
          <TransactionHistory
            key={account.publicKey}
            publicKey={account.publicKey}
            network={network}
            {...(horizonUrl ? { horizonUrl } : {})}
          />
        </div>
      </div>
    </section>
  );
}
