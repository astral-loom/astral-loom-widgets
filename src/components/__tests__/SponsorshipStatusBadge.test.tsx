import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import {
  SponsorshipStatusBadge,
  buildExplorerAccountUrl,
  calculateSponsoredReserveXlm,
  formatReserveXlm,
} from '../SponsorshipStatusBadge';

const SPONSOR_KEY = Keypair.random().publicKey();

describe('SponsorshipStatusBadge (#160)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('calculates sponsored reserve XLM accurately (count * 0.5 XLM)', () => {
    expect(calculateSponsoredReserveXlm(0)).toBe(0);
    expect(calculateSponsoredReserveXlm(-2)).toBe(0);
    expect(calculateSponsoredReserveXlm(1)).toBe(0.5);
    expect(calculateSponsoredReserveXlm(3)).toBe(1.5);
    expect(calculateSponsoredReserveXlm(4)).toBe(2);
    expect(formatReserveXlm(3)).toBe('1.5 XLM');
    expect(formatReserveXlm(2)).toBe('1 XLM');
  });

  it('returns null when neither sponsor nor sponsoring/sponsored counts are active', () => {
    const { container } = render(<SponsorshipStatusBadge />);
    expect(container.firstChild).toBeNull();
  });

  it('renders sponsored badge, popover details, explorer link, and revoke callback', async () => {
    const onRevoke = vi.fn().mockResolvedValue(undefined);

    render(
      <SponsorshipStatusBadge
        sponsor={SPONSOR_KEY}
        numSponsored={2}
        network="mainnet"
        onRevoke={onRevoke}
      />,
    );

    const truncated = `${SPONSOR_KEY.slice(0, 4)}...${SPONSOR_KEY.slice(-4)}`;
    const pill = screen.getByRole('button', { name: `Sponsored by ${truncated}` });
    expect(pill.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(pill);
    expect(pill.getAttribute('aria-expanded')).toBe('true');

    const dialog = screen.getByRole('dialog', { name: /sponsorship details/i });
    expect(dialog.textContent).toContain(SPONSOR_KEY);
    expect(dialog.textContent).toContain('2 entries (1 XLM)');

    const explorerLink = screen.getByRole('link', {
      name: /View sponsor on Stellar Expert/i,
    }) as HTMLAnchorElement;
    expect(explorerLink.href).toBe(buildExplorerAccountUrl(SPONSOR_KEY, 'mainnet'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Revoke sponsorship/i }));
    });
    expect(onRevoke).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders both pills when an account is sponsored and also sponsoring others', () => {
    render(<SponsorshipStatusBadge sponsor={SPONSOR_KEY} numSponsoring={3} numSponsored={1} />);

    expect(screen.getByText(/Sponsored by /)).toBeDefined();
    expect(screen.getByText('Sponsoring 3 entries (1.5 XLM)')).toBeDefined();
  });
});
