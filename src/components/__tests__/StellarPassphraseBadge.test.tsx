import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import {
  StellarPassphraseBadge,
  computeNetworkId,
  truncateNetworkId,
} from '../StellarPassphraseBadge';

const TESTNET_ID = 'cee0302d59844d32bdca915c8203dd44b33fbb7edc19051ea37abedf28ecd472';
const MAINNET_ID = computeNetworkId('Public Global Stellar Network ; September 2015');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function mockClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
    writable: true,
  });
  return writeText;
}

describe('computeNetworkId', () => {
  it('hashes the testnet passphrase to the well known network id', () => {
    expect(computeNetworkId('Test SDF Network ; September 2015')).toBe(TESTNET_ID);
  });

  it('produces a different id for mainnet', () => {
    expect(MAINNET_ID).not.toBe(TESTNET_ID);
    expect(MAINNET_ID).toHaveLength(64);
  });

  it('returns 64 lowercase hex characters for an arbitrary passphrase', () => {
    const id = computeNetworkId('Standalone Network ; February 2017');
    expect(id).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('truncateNetworkId', () => {
  it('keeps the first 8 and last 4 characters', () => {
    expect(truncateNetworkId(TESTNET_ID)).toBe('cee0302d...d472');
  });

  it('leaves short values untouched', () => {
    expect(truncateNetworkId('abc123')).toBe('abc123');
  });
});

describe('StellarPassphraseBadge', () => {
  it('renders the preset network name and truncated network id', () => {
    const { container } = render(<StellarPassphraseBadge network="testnet" />);

    expect(screen.getByText('testnet')).toBeTruthy();
    expect(screen.getByText('cee0302d...d472')).toBeTruthy();

    const root = container.querySelector('.loom-passphrase-badge');
    expect(root?.getAttribute('data-loom-network')).toBe('testnet');
    expect(root?.getAttribute('data-loom-custom')).toBe('false');
  });

  it('exposes the full network id in the badge title', () => {
    render(<StellarPassphraseBadge network="testnet" />);
    const idNode = screen.getByText('cee0302d...d472');
    expect(idNode.getAttribute('title')).toContain(TESTNET_ID);
  });

  it('does not flag a built-in preset as custom', () => {
    render(<StellarPassphraseBadge network="mainnet" />);
    expect(screen.queryByText('custom')).toBeNull();
    expect(screen.getByText('mainnet')).toBeTruthy();
  });

  it('flags a custom passphrase override', () => {
    const { container } = render(
      <StellarPassphraseBadge network="testnet" customPassphrase="Local Standalone ; DEV" />,
    );

    expect(screen.getByText('custom')).toBeTruthy();
    expect(
      container.querySelector('.loom-passphrase-badge')?.getAttribute('data-loom-custom'),
    ).toBe('true');
    expect(screen.queryByText('cee0302d...d472')).toBeNull();
    expect(
      screen.getByText(truncateNetworkId(computeNetworkId('Local Standalone ; DEV'))),
    ).toBeTruthy();
  });

  it('treats a passphrase identical to the preset as built-in', () => {
    const { container } = render(
      <StellarPassphraseBadge
        network="testnet"
        customPassphrase="Test SDF Network ; September 2015"
      />,
    );
    expect(
      container.querySelector('.loom-passphrase-badge')?.getAttribute('data-loom-custom'),
    ).toBe('false');
  });

  it('flags a custom Horizon endpoint only', () => {
    render(<StellarPassphraseBadge network="testnet" horizonUrl="http://localhost:8000" />);
    expect(screen.getByText('custom')).toBeTruthy();
  });

  it('ignores whitespace-only overrides', () => {
    const { container } = render(
      <StellarPassphraseBadge network="testnet" customPassphrase="   " horizonUrl="  " />,
    );
    expect(
      container.querySelector('.loom-passphrase-badge')?.getAttribute('data-loom-custom'),
    ).toBe('false');
  });

  it('keeps the details popover collapsed by default', () => {
    render(<StellarPassphraseBadge network="testnet" />);
    expect(screen.queryByRole('dialog')).toBeNull();

    const toggle = screen.getByRole('button', { name: /details/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens the popover with the full passphrase and every endpoint', () => {
    render(<StellarPassphraseBadge network="futurenet" />);

    fireEvent.click(screen.getByRole('button', { name: /details/i }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('Test SDF Future Network ; October 2022');
    expect(dialog.textContent).toContain('https://horizon-futurenet.stellar.org');
    expect(dialog.textContent).toContain('https://rpc-futurenet.stellar.org');
    expect(screen.getByRole('button', { name: /details/i }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('wires aria-controls to the popover id', () => {
    render(<StellarPassphraseBadge network="testnet" />);
    const toggle = screen.getByRole('button', { name: /details/i });
    fireEvent.click(toggle);
    const dialog = screen.getByRole('dialog');
    expect(toggle.getAttribute('aria-controls')).toBe(dialog.id);
    expect(dialog.id).not.toBe('');
  });

  it('opens on first paint when showDetailsPopover is set', () => {
    render(<StellarPassphraseBadge network="testnet" showDetailsPopover />);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('shows the override warning inside the popover when customised', () => {
    render(
      <StellarPassphraseBadge
        network="testnet"
        customPassphrase="Local Standalone ; DEV"
        showDetailsPopover
      />,
    );
    expect(screen.getByRole('note')).toBeTruthy();
    expect(screen.getByRole('dialog').textContent).toContain('Local Standalone ; DEV');
  });

  it('omits the warning for a pristine preset', () => {
    render(<StellarPassphraseBadge network="testnet" showDetailsPopover />);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('closes the popover with Escape', () => {
    render(<StellarPassphraseBadge network="testnet" showDetailsPopover />);
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the popover when toggled again', () => {
    render(<StellarPassphraseBadge network="testnet" showDetailsPopover />);
    fireEvent.click(screen.getByRole('button', { name: /hide details/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('copies the passphrase and confirms inline', async () => {
    const writeText = mockClipboard();
    vi.useFakeTimers();

    render(<StellarPassphraseBadge network="testnet" showDetailsPopover />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copy passphrase/i }));
    });

    expect(writeText).toHaveBeenCalledWith('Test SDF Network ; September 2015');
    expect(screen.getByRole('button', { name: /copy passphrase/i }).textContent).toBe('Copied!');

    act(() => {
      vi.advanceTimersByTime(1800);
    });

    expect(screen.getByRole('button', { name: /copy passphrase/i }).textContent).toBe('Copy');
  });

  it('copies endpoints and the network id', async () => {
    const writeText = mockClipboard();
    render(<StellarPassphraseBadge network="mainnet" showDetailsPopover />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copy horizon/i }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copy soroban rpc/i }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copy network id/i }));
    });

    expect(writeText).toHaveBeenCalledWith('https://horizon.stellar.org');
    expect(writeText).toHaveBeenCalledWith('https://mainnet.sorobanrpc.com');
    expect(writeText).toHaveBeenCalledWith(MAINNET_ID);
  });

  it('survives a missing clipboard implementation', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
      writable: true,
    });

    render(<StellarPassphraseBadge network="testnet" showDetailsPopover />);
    const button = screen.getByRole('button', { name: /copy passphrase/i });

    await act(async () => {
      fireEvent.click(button);
    });

    expect(button.textContent).toBe('Copy');
  });

  it('survives a clipboard write rejection', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
      writable: true,
    });

    render(<StellarPassphraseBadge network="testnet" showDetailsPopover />);
    const button = screen.getByRole('button', { name: /copy passphrase/i });

    await act(async () => {
      fireEvent.click(button);
    });

    expect(button.textContent).toBe('Copy');
  });

  it('uses custom endpoint values in the popover', () => {
    render(
      <StellarPassphraseBadge
        network="testnet"
        horizonUrl="http://localhost:8000"
        rpcUrl="http://localhost:8010"
        showDetailsPopover
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('http://localhost:8000');
    expect(dialog.textContent).toContain('http://localhost:8010');
    expect(dialog.textContent).not.toContain('https://horizon-testnet.stellar.org');
  });

  it('merges an extra className', () => {
    const { container } = render(<StellarPassphraseBadge network="testnet" className="extra" />);
    const root = container.querySelector('.loom-passphrase-badge');
    expect(root?.classList.contains('extra')).toBe(true);
  });
});

describe('StellarPassphraseBadge accessibility', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('labels the copy buttons and the dialog', () => {
    render(<StellarPassphraseBadge network="testnet" showDetailsPopover />);

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe(
      'testnet network configuration',
    );
    expect(screen.getByRole('button', { name: /copy passphrase/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy network id/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy horizon/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy soroban rpc/i })).toBeTruthy();
  });

  it('marks the status dot as decorative', () => {
    const { container } = render(<StellarPassphraseBadge network="testnet" />);
    const dot = container.querySelector('.loom-passphrase-dot');
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
  });
});
