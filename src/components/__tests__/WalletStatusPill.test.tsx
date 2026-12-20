import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  horizonUrl: '',
  callMock: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        constructor(url: string) {
          state.horizonUrl = url;
        }
        accounts() {
          return {
            accountId: () => ({
              call: state.callMock,
            }),
          };
        }
      },
    },
  };
});

import { WalletStatusPill } from '../WalletStatusPill';

const validKey = Keypair.random().publicKey();

describe('WalletStatusPill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.horizonUrl = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('renders network pill, identicon, truncated key, and controlled XLM balance', () => {
    const { container } = render(
      <WalletStatusPill
        publicKey={validKey}
        network="mainnet"
        xlmBalance="1234.5678"
        className="custom-pill"
      />,
    );

    expect(container.querySelector('.loom-wallet-pill.custom-pill')).toBeTruthy();
    expect(container.querySelector('svg.loom-wallet-pill-avatar')).toBeTruthy();
    expect(screen.getByText('mainnet')).toBeTruthy();
    expect(screen.getByText('1,234.57 XLM')).toBeTruthy();
    expect(screen.getByText(`${validKey.slice(0, 4)}...${validKey.slice(-4)}`)).toBeTruthy();
    expect(state.callMock).not.toHaveBeenCalled();
  });

  it('fetches live XLM balance from Horizon when fetchBalance is true', async () => {
    state.callMock.mockResolvedValueOnce({
      balances: [
        { asset_type: 'credit_alphanum4', asset_code: 'USDC', balance: '10.0000000' },
        { asset_type: 'native', balance: '42.5000000' },
      ],
    });

    render(<WalletStatusPill publicKey={validKey} network="testnet" fetchBalance />);

    await waitFor(() => {
      expect(screen.getByText('42.5 XLM')).toBeTruthy();
    });
    expect(state.horizonUrl).toBe('https://horizon-testnet.stellar.org');
    expect(state.callMock).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard navigation, Escape close, and outside-click close', () => {
    render(<WalletStatusPill publicKey={validKey} network="testnet" />);

    const trigger = screen.getByRole('button');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    const menuId = trigger.getAttribute('aria-controls');
    expect(menuId).toBeTruthy();

    // Open with ArrowDown
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    const menu = screen.getByRole('menu');
    expect(menu.id).toBe(menuId);

    const items = screen.getAllByRole('menuitem');
    expect(items).toHaveLength(3);
    expect(document.activeElement).toBe(items[0]);

    // ArrowDown moves to second item
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);

    // End moves to last item
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[2]);

    // ArrowUp moves back to second item
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[1]);

    // Home moves to first item
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);

    // Escape closes menu and restores focus to trigger
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    // Reopen and close via outside click
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('handles Copy Address, View on Stellar Expert, network switching, and Disconnect', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const onDisconnect = vi.fn();
    const onSwitchNetwork = vi.fn();

    render(
      <WalletStatusPill
        publicKey={validKey}
        network="mainnet"
        onDisconnect={onDisconnect}
        onSwitchNetwork={onSwitchNetwork}
      />,
    );

    fireEvent.click(screen.getByRole('button'));

    // Copy Address
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy Address' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(validKey);
      expect(screen.getByRole('menuitem', { name: 'Copied Address' })).toBeTruthy();
    });

    // View on Stellar Expert link
    const explorerLink = screen.getByRole('menuitem', {
      name: 'View on Stellar Expert',
    }) as HTMLAnchorElement;
    expect(explorerLink.href).toBe(`https://stellar.expert/explorer/public/account/${validKey}`);
    expect(explorerLink.target).toBe('_blank');

    // Switch network
    fireEvent.click(screen.getByRole('menuitem', { name: 'testnet' }));
    expect(onSwitchNetwork).toHaveBeenCalledWith('testnet');
    expect(screen.queryByRole('menu')).toBeNull();

    // Reopen and Disconnect
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Disconnect' }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
