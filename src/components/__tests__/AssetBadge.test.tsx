import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { expectAccessible } from '../../__tests__/a11y';
import { AssetBadge, stellarExpertAssetUrl } from '../AssetBadge';

const issuer = Keypair.random().publicKey();

describe('AssetBadge', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders native XLM with inline SVG icon and Native label', () => {
    render(<AssetBadge assetCode="XLM" />);
    expect(screen.getByText('XLM')).toBeTruthy();
    expect(screen.getByText('Native')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Stellar XLM' })).toBeTruthy();
  });

  it('does NOT mark non-XLM asset without issuer as Native', () => {
    render(<AssetBadge assetCode="USDC" />);
    expect(screen.getByText('USDC')).toBeTruthy();
    expect(screen.queryByText('Native')).toBeNull();
  });

  it('does NOT mark spoofed issued XLM (with issuer) as Native', () => {
    render(<AssetBadge assetCode="XLM" issuer={issuer} />);
    expect(screen.queryByText('Native')).toBeNull();
    expect(screen.getByText(`${issuer.slice(0, 4)}...${issuer.slice(-4)}`)).toBeTruthy();
  });

  it('falls back to monogram icon when custom iconUrl fails to load', () => {
    const { container } = render(
      <AssetBadge assetCode="AQUA" issuer={issuer} iconUrl="https://broken.invalid/logo.png" />,
    );
    const img = screen.getByRole('img', { name: 'AQUA' });
    fireEvent.error(img);
    expect(container.querySelector('.loom-asset-icon-fallback')?.textContent).toBe('A');
  });

  describe('untrusted icon URLs and asset codes (#166)', () => {
    it.each([
      ['javascript: URL', 'javascript:alert(1)'],
      ['mixed-case javascript: URL', 'JaVaScRiPt:alert(1)'],
      ['tab-split javascript: URL', 'java\tscript:alert(1)'],
      ['vbscript: URL', 'vbscript:msgbox(1)'],
      ['SVG data URL', 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+'],
      ['plain http URL', 'http://example.com/icon.png'],
    ])('blocks a %s and shows the fallback letter', (_label, iconUrl) => {
      const { container } = render(
        <AssetBadge assetCode="USDC" issuer={issuer} iconUrl={iconUrl} />,
      );
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('.loom-asset-icon-fallback')?.textContent).toBe('U');
    });

    it('still renders an https icon', () => {
      render(
        <AssetBadge assetCode="USDC" issuer={issuer} iconUrl="https://example.com/usdc.png" />,
      );
      expect(screen.getByRole('img', { name: 'USDC' }).getAttribute('src')).toBe(
        'https://example.com/usdc.png',
      );
    });

    it('strips BiDi overrides from the asset code', () => {
      const { container } = render(<AssetBadge assetCode={'\u202EUSDC\u202C'} issuer={issuer} />);
      expect(container.querySelector('.loom-asset-code')?.textContent).toBe('USDC');
      expect(container.querySelector('.loom-asset-icon-fallback')?.textContent).toBe('U');
    });
  });

  describe('interactive details popover (#107)', () => {
    it('keeps non-interactive rendering as a plain div without a button trigger', () => {
      render(<AssetBadge assetCode="USDC" issuer={issuer} />);
      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('opens and closes via click, Escape (restoring focus), and outside click', () => {
      render(
        <div>
          <button type="button">Outside target</button>
          <AssetBadge
            assetCode="USDC"
            issuer={issuer}
            domain="centre.io"
            network="mainnet"
            interactive
          />
        </div>,
      );

      const trigger = screen.getByRole('button', { name: /USDC/i });
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('dialog')).toBeNull();

      // Open on click
      fireEvent.click(trigger);
      expect(trigger.getAttribute('aria-expanded')).toBe('true');

      const dialog = screen.getByRole('dialog', { name: 'USDC asset details' });
      expect(dialog.id).toBe(trigger.getAttribute('aria-controls'));
      expect(dialog.textContent).toContain('USDC');
      expect(dialog.textContent).toContain(issuer);
      expect(dialog.textContent).toContain('centre.io');

      const link = screen.getByRole('link', { name: 'View on Stellar Expert' });
      expect(link.getAttribute('href')).toBe(
        `https://stellar.expert/explorer/public/asset/USDC-${issuer}`,
      );
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');

      // Escape dismisses and returns focus to the trigger
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(trigger);

      // Reopen and dismiss via outside click (clicking inside does not dismiss)
      fireEvent.click(trigger);
      const reopened = screen.getByRole('dialog', { name: 'USDC asset details' });
      fireEvent.pointerDown(reopened);
      expect(screen.getByRole('dialog')).toBeTruthy();

      fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside target' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });

    it('copies full issuer StrKey and cleans up the feedback timer on unmount', async () => {
      vi.useFakeTimers();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });

      const { unmount } = render(<AssetBadge assetCode="USDC" issuer={issuer} interactive />);

      fireEvent.click(screen.getByRole('button', { name: /USDC/i }));
      const copyBtn = screen.getByRole('button', { name: 'Copy USDC issuer' });

      await act(async () => {
        fireEvent.click(copyBtn);
        await Promise.resolve();
      });

      expect(writeText).toHaveBeenCalledWith(issuer);
      expect(copyBtn.textContent).toBe('Copied!');
      expect(vi.getTimerCount()).toBe(1);

      unmount();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('preserves anti-spoofing native XLM detection in interactive mode and builds explorer URLs', () => {
      expect(stellarExpertAssetUrl('XLM', undefined, 'testnet')).toBe(
        'https://stellar.expert/explorer/testnet/asset/XLM',
      );
      expect(stellarExpertAssetUrl('XLM', issuer, 'mainnet')).toBe(
        `https://stellar.expert/explorer/public/asset/XLM-${issuer}`,
      );
      expect(stellarExpertAssetUrl('USDC', issuer, 'futurenet')).toBe(
        `https://stellar.expert/explorer/futurenet/asset/USDC-${issuer}`,
      );

      // Genuine native XLM
      const { rerender } = render(<AssetBadge assetCode="XLM" network="testnet" interactive />);
      fireEvent.click(screen.getByRole('button', { name: /XLM/i }));
      const dialog = screen.getByRole('dialog', { name: 'XLM asset details' });
      expect(dialog.textContent).toContain('Native');
      expect(screen.queryByRole('button', { name: /Copy XLM issuer/i })).toBeNull();
      expect(
        screen.getByRole('link', { name: 'View on Stellar Expert' }).getAttribute('href'),
      ).toBe('https://stellar.expert/explorer/testnet/asset/XLM');

      // Spoofed issued XLM must show issuer and NOT Native
      rerender(<AssetBadge assetCode="XLM" issuer={issuer} network="testnet" interactive />);
      expect(screen.getByRole('dialog').textContent).not.toContain('Native');
      expect(screen.getByRole('dialog').textContent).toContain(issuer);
      expect(screen.getByRole('button', { name: 'Copy XLM issuer' })).toBeTruthy();
      expect(
        screen.getByRole('link', { name: 'View on Stellar Expert' }).getAttribute('href'),
      ).toBe(`https://stellar.expert/explorer/testnet/asset/XLM-${issuer}`);
    });

    it('sanitizes BiDi characters from the domain badge', () => {
      render(
        <AssetBadge
          assetCode="USDC"
          issuer={issuer}
          domain={'\u202Ecentre.io\u202C'}
          interactive
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /USDC/i }));
      expect(screen.getByText('centre.io')).toBeTruthy();
    });

    it.each(['light', 'dark'] as const)(
      'passes WCAG 2.2 AA accessibility audit when popover is open in %s theme',
      async (theme) => {
        const { container } = render(
          <div data-loom-theme={theme}>
            <AssetBadge
              assetCode="USDC"
              issuer={issuer}
              domain="centre.io"
              network="mainnet"
              interactive
            />
          </div>,
        );
        fireEvent.click(screen.getByRole('button', { name: /USDC/i }));
        expect(screen.getByRole('dialog')).toBeTruthy();
        await expectAccessible(container);
      },
    );
  });
});
