import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { NetworkBanner } from '../NetworkBanner';

describe('NetworkBanner', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders nothing when wallet and app are both aligned on mainnet', () => {
    const { container } = render(<NetworkBanner appNetwork="mainnet" walletNetwork="mainnet" />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('renders nothing on mainnet with no wallet connected', () => {
    const { container, rerender } = render(<NetworkBanner appNetwork="mainnet" />);
    expect(container.firstChild).toBeNull();

    rerender(<NetworkBanner appNetwork="mainnet" walletNetwork={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders a high-priority alert on network mismatch naming both networks', () => {
    render(<NetworkBanner appNetwork="mainnet" walletNetwork="testnet" />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Network mismatch');
    expect(alert.textContent).toContain('Testnet');
    expect(alert.textContent).toContain('Mainnet');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('mismatch takes priority over the informational banner', () => {
    render(<NetworkBanner appNetwork="testnet" walletNetwork="mainnet" />);
    expect(screen.getByRole('alert').textContent).toContain('Mainnet');
    expect(screen.getByRole('alert').textContent).toContain('Testnet');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('calls onSwitchNetwork from the Switch network action labelled with the target', () => {
    const onSwitchNetwork = vi.fn();
    render(
      <NetworkBanner
        appNetwork="mainnet"
        walletNetwork="futurenet"
        onSwitchNetwork={onSwitchNetwork}
      />,
    );
    const button = screen.getByRole('button', { name: 'Switch network to Mainnet' });
    expect(button.textContent).toContain('Switch network');
    expect(onSwitchNetwork).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(onSwitchNetwork).toHaveBeenCalledTimes(1);
  });

  it('omits the switch action when no onSwitchNetwork is provided', () => {
    render(<NetworkBanner appNetwork="mainnet" walletNetwork="testnet" />);
    expect(screen.queryByRole('button', { name: /switch network/i })).toBeNull();
  });

  it('renders a gentle status banner on testnet when aligned', () => {
    render(<NetworkBanner appNetwork="testnet" walletNetwork="testnet" />);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('Testnet');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: /switch network/i })).toBeNull();
  });

  it('renders a gentle status banner on futurenet with no wallet connected', () => {
    render(<NetworkBanner appNetwork="futurenet" walletNetwork={null} />);
    expect(screen.getByRole('status').textContent).toContain('Futurenet');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is not dismissible by default', () => {
    render(<NetworkBanner appNetwork="testnet" walletNetwork="testnet" />);
    expect(screen.queryByRole('button', { name: /dismiss/i })).toBeNull();
  });

  it('dismisses the informational banner via a keyboard-accessible button', () => {
    render(<NetworkBanner appNetwork="testnet" walletNetwork="testnet" dismissible />);
    const dismiss = screen.getByRole('button', { name: 'Dismiss network banner' });
    expect(dismiss.tagName).toBe('BUTTON');
    expect(dismiss.getAttribute('type')).toBe('button');
    dismiss.focus();
    expect(document.activeElement).toBe(dismiss);
    fireEvent.click(dismiss);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('never dismisses an active mismatch on dismissible alone', () => {
    render(<NetworkBanner appNetwork="mainnet" walletNetwork="testnet" dismissible />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /dismiss/i })).toBeNull();
  });

  it('dismisses a mismatch only when allowDismissMismatch is explicitly set', () => {
    render(
      <NetworkBanner
        appNetwork="mainnet"
        walletNetwork="testnet"
        dismissible
        allowDismissMismatch
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss network banner' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('resets dismissed state when the networks change', () => {
    const { rerender } = render(
      <NetworkBanner appNetwork="testnet" walletNetwork="testnet" dismissible />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss network banner' }));
    expect(screen.queryByRole('status')).toBeNull();

    // Same networks: stays dismissed.
    rerender(<NetworkBanner appNetwork="testnet" walletNetwork="testnet" dismissible />);
    expect(screen.queryByRole('status')).toBeNull();

    // Network change: banner surfaces again for the new situation.
    rerender(<NetworkBanner appNetwork="futurenet" walletNetwork="futurenet" dismissible />);
    expect(screen.getByRole('status').textContent).toContain('Futurenet');
  });

  it('re-surfaces a dismissed mismatch when the wallet network changes', () => {
    const { rerender } = render(
      <NetworkBanner
        appNetwork="mainnet"
        walletNetwork="testnet"
        dismissible
        allowDismissMismatch
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss network banner' }));
    expect(screen.queryByRole('alert')).toBeNull();

    rerender(
      <NetworkBanner
        appNetwork="mainnet"
        walletNetwork="futurenet"
        dismissible
        allowDismissMismatch
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Futurenet');
    expect(alert.textContent).toContain('Mainnet');
  });

  it('applies a custom className alongside the banner classes', () => {
    render(<NetworkBanner appNetwork="testnet" className="my-banner" />);
    const status = screen.getByRole('status');
    expect(status.className).toContain('loom-network-banner');
    expect(status.className).toContain('loom-network-banner-info');
    expect(status.className).toContain('my-banner');
  });
});
