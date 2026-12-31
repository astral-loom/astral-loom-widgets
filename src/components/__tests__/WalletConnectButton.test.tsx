import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { WalletConnectButton, type WalletAdapter } from '../WalletConnectButton';

const KEY = 'GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW';

function makeAdapter(over: Partial<WalletAdapter> = {}): WalletAdapter {
  return {
    connect: vi.fn().mockResolvedValue(KEY),
    getPublicKey: vi.fn().mockResolvedValue(null),
    ...over,
  };
}

describe('WalletConnectButton', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows loading during initial check, then the connect button', async () => {
    render(<WalletConnectButton adapter={makeAdapter()} />);
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
    const btn = await screen.findByRole('button', { name: 'Connect Wallet' });
    expect((btn as HTMLButtonElement).disabled).toBe(false);
  });

  it('restores an existing session and calls onConnect', async () => {
    const onConnect = vi.fn();
    render(
      <WalletConnectButton
        adapter={makeAdapter({ getPublicKey: vi.fn().mockResolvedValue(KEY) })}
        onConnect={onConnect}
      />,
    );
    expect(await screen.findByText('GABC...TUVW')).toBeTruthy();
    expect(onConnect).toHaveBeenCalledWith(KEY);
  });

  it('connects on click and shows truncated key', async () => {
    const adapter = makeAdapter();
    const onConnect = vi.fn();
    render(<WalletConnectButton adapter={adapter} onConnect={onConnect} className="x" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Wallet' }));
    expect(await screen.findByText('GABC...TUVW')).toBeTruthy();
    expect(adapter.connect).toHaveBeenCalled();
    expect(onConnect).toHaveBeenCalledWith(KEY);
    expect(document.querySelector('.loom-wallet.x')).toBeTruthy();
  });

  it('shows role="alert" and calls onError when connect fails', async () => {
    const onError = vi.fn();
    render(
      <WalletConnectButton
        adapter={makeAdapter({ connect: vi.fn().mockRejectedValue(new Error('User rejected')) })}
        onError={onError}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Wallet' }));
    expect((await screen.findByRole('alert')).textContent).toBe('User rejected');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'User rejected' }));
  });

  it('reports errors from the initial getPublicKey check', async () => {
    render(
      <WalletConnectButton
        adapter={makeAdapter({ getPublicKey: vi.fn().mockRejectedValue('boom') })}
      />,
    );
    expect((await screen.findByRole('alert')).textContent).toBe('boom');
  });

  it('copies the full key and shows feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<WalletConnectButton adapter={makeAdapter({ getPublicKey: async () => KEY })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Copy public key to clipboard' }));
    await waitFor(() => expect(screen.getByText('Copied!')).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith(KEY);
  });

  it('surfaces an alert when clipboard is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<WalletConnectButton adapter={makeAdapter({ getPublicKey: async () => KEY })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Copy public key to clipboard' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Copy failed');
  });

  it('disconnects, calling adapter.disconnect and onDisconnect', async () => {
    const disconnect = vi.fn();
    const onDisconnect = vi.fn();
    render(
      <WalletConnectButton
        adapter={makeAdapter({ getPublicKey: async () => KEY, disconnect })}
        onDisconnect={onDisconnect}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('button', { name: 'Connect Wallet' })).toBeTruthy();
    expect(disconnect).toHaveBeenCalled();
    expect(onDisconnect).toHaveBeenCalled();
  });

  it('disconnects when adapter has no disconnect method', async () => {
    render(<WalletConnectButton adapter={makeAdapter({ getPublicKey: async () => KEY })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('button', { name: 'Connect Wallet' })).toBeTruthy();
  });

  it('stays connected and alerts if adapter.disconnect throws', async () => {
    render(
      <WalletConnectButton
        adapter={makeAdapter({
          getPublicKey: async () => KEY,
          disconnect: () => Promise.reject(new Error('nope')),
        })}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect((await screen.findByRole('alert')).textContent).toBe('nope');
    expect(screen.getByText('GABC...TUVW')).toBeTruthy();
  });
});
