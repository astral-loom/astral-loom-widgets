import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrKey } from '@stellar/stellar-sdk';
import { AddressDisplay, stellarExpertUrl } from '../AddressDisplay';

const ACCOUNT = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 7));

function mockClipboard(writeText: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
}

describe('stellarExpertUrl', () => {
  it('builds account URLs for all three networks (mainnet segment is "public")', () => {
    expect(stellarExpertUrl(ACCOUNT, 'mainnet')).toBe(
      `https://stellar.expert/explorer/public/account/${ACCOUNT}`,
    );
    expect(stellarExpertUrl(ACCOUNT, 'testnet')).toBe(
      `https://stellar.expert/explorer/testnet/account/${ACCOUNT}`,
    );
    expect(stellarExpertUrl(ACCOUNT, 'futurenet')).toBe(
      `https://stellar.expert/explorer/futurenet/account/${ACCOUNT}`,
    );
  });

  it('builds contract URLs for all three networks', () => {
    expect(CONTRACT.startsWith('C')).toBe(true);
    expect(stellarExpertUrl(CONTRACT, 'mainnet')).toBe(
      `https://stellar.expert/explorer/public/contract/${CONTRACT}`,
    );
    expect(stellarExpertUrl(CONTRACT, 'testnet')).toBe(
      `https://stellar.expert/explorer/testnet/contract/${CONTRACT}`,
    );
    expect(stellarExpertUrl(CONTRACT, 'futurenet')).toBe(
      `https://stellar.expert/explorer/futurenet/contract/${CONTRACT}`,
    );
  });

  it('defaults to testnet', () => {
    expect(stellarExpertUrl(ACCOUNT)).toBe(
      `https://stellar.expert/explorer/testnet/account/${ACCOUNT}`,
    );
  });
});

describe('AddressDisplay', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders a truncated address with full address in title, label, and className', () => {
    const { container } = render(
      <AddressDisplay address={ACCOUNT} label="Treasury" className="my-pill" />,
    );
    const value = screen.getByTitle(ACCOUNT);
    expect(value.textContent).toBe(`${ACCOUNT.slice(0, 4)}...${ACCOUNT.slice(-4)}`);
    expect(screen.getByText('Treasury')).toBeTruthy();
    expect(container.querySelector('.loom-address-display.my-pill')).toBeTruthy();
    expect(screen.getByRole('group', { name: `Treasury: ${ACCOUNT}` })).toBeTruthy();
  });

  it('honours custom startChars/endChars', () => {
    render(<AddressDisplay address={CONTRACT} startChars={6} endChars={6} />);
    expect(screen.getByTitle(CONTRACT).textContent).toBe(
      `${CONTRACT.slice(0, 6)}...${CONTRACT.slice(-6)}`,
    );
  });

  it('links to Stellar Expert for the selected network in a new tab', () => {
    render(<AddressDisplay address={CONTRACT} network="mainnet" />);
    const link = screen.getByRole('link', {
      name: `View address ${CONTRACT} on Stellar Expert (mainnet)`,
    });
    expect(link.getAttribute('href')).toBe(
      `https://stellar.expert/explorer/public/contract/${CONTRACT}`,
    );
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });

  it('defaults the explorer link to testnet', () => {
    render(<AddressDisplay address={ACCOUNT} />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe(
      `https://stellar.expert/explorer/testnet/account/${ACCOUNT}`,
    );
  });

  it('copies the full address and announces via aria-live, then resets', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    mockClipboard(writeText);

    render(<AddressDisplay address={ACCOUNT} />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Copy address ${ACCOUNT}` }));
    });

    expect(writeText).toHaveBeenCalledWith(ACCOUNT);
    expect(status.textContent).toBe('Address copied to clipboard.');

    act(() => {
      vi.advanceTimersByTime(1800);
    });
    expect(status.textContent).toBe('');
  });

  it('cleans up the copy-feedback timeout on unmount', async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const writeText = vi.fn().mockResolvedValue(undefined);
    mockClipboard(writeText);

    const { unmount } = render(<AddressDisplay address={ACCOUNT} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Copy address ${ACCOUNT}` }));
    });
    expect(screen.getByRole('status').textContent).toBe('Address copied to clipboard.');

    clearTimeoutSpy.mockClear();
    unmount();
    expect(clearTimeoutSpy).toHaveBeenCalled();

    // Advancing past the feedback window after unmount must not warn/error.
    act(() => {
      vi.advanceTimersByTime(5000);
    });
  });

  it('announces copy failure when the clipboard write rejects', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    mockClipboard(writeText);

    render(<AddressDisplay address={ACCOUNT} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Copy address ${ACCOUNT}` }));
    });
    expect(screen.getByRole('status').textContent).toBe('Copy failed.');

    act(() => {
      vi.advanceTimersByTime(1800);
    });
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('toggles the QR popover on click with aria-expanded/haspopup/controls', () => {
    render(<AddressDisplay address={ACCOUNT} />);
    const toggle = screen.getByRole('button', {
      name: `Show QR code for address ${ACCOUNT}`,
    });
    expect(toggle.getAttribute('aria-haspopup')).toBe('dialog');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const dialog = screen.getByRole('dialog', { name: `QR code for address ${ACCOUNT}` });
    expect(toggle.getAttribute('aria-controls')).toBe(dialog.id);
    expect(dialog.querySelector('svg')).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the QR popover on Escape and returns focus to the toggle', () => {
    render(<AddressDisplay address={ACCOUNT} />);
    const toggle = screen.getByRole('button', {
      name: `Show QR code for address ${ACCOUNT}`,
    });
    fireEvent.click(toggle);
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('hides copy, explorer, and QR actions when disabled', () => {
    render(
      <AddressDisplay
        address={ACCOUNT}
        showCopy={false}
        showExplorerLink={false}
        showQrPopover={false}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByTitle(ACCOUNT)).toBeTruthy();
  });

  it('shows a deterministic aria-hidden avatar only when showAvatar is set', () => {
    const { container, rerender } = render(<AddressDisplay address={ACCOUNT} />);
    expect(container.querySelector('.loom-address-avatar')).toBeNull();

    rerender(<AddressDisplay address={ACCOUNT} showAvatar />);
    const avatar = container.querySelector('.loom-address-avatar');
    expect(avatar).toBeTruthy();
    expect(avatar?.getAttribute('aria-hidden')).toBe('true');
    expect(avatar?.textContent).toBe(ACCOUNT.slice(0, 2));
    const firstStyle = avatar?.getAttribute('style');

    rerender(<AddressDisplay address={ACCOUNT} showAvatar />);
    expect(container.querySelector('.loom-address-avatar')?.getAttribute('style')).toBe(firstStyle);
  });
});
