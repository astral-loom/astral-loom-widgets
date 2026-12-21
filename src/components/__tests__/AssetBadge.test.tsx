import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair, StrKey } from '@stellar/stellar-sdk';
import { expectAccessible } from '../../__tests__/a11y';
import { AssetBadge, formatFeeBps } from '../AssetBadge';

const issuer = Keypair.random().publicKey();
const contractId = StrKey.encodeContract(Buffer.alloc(32, 7));

describe('AssetBadge', () => {
  afterEach(() => {
    cleanup();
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

  describe('LP pair and Soroban SAC variants (#108)', () => {
    it('formats fee basis points accurately', () => {
      expect(formatFeeBps(30)).toBe('0.3%');
      expect(formatFeeBps(5)).toBe('0.05%');
      expect(formatFeeBps(100)).toBe('1%');
      expect(formatFeeBps(0)).toBe('0%');
    });

    it('renders LP pair mode with overlapping dual icons, A / B label, and fee pill', () => {
      const { container } = render(
        <AssetBadge
          variant="lp"
          assetCode="XLM"
          pairAsset={{
            assetCode: 'USDC',
            issuer,
            iconUrl: 'https://example.com/usdc.png',
          }}
          feeBps={30}
        />,
      );

      expect(container.querySelector('.loom-asset-badge-lp')).toBeTruthy();
      expect(container.querySelector('.loom-asset-icon-pair')).toBeTruthy();
      expect(screen.getByRole('img', { name: 'Stellar XLM' })).toBeTruthy();
      expect(screen.getByRole('img', { name: 'USDC' }).getAttribute('src')).toBe(
        'https://example.com/usdc.png',
      );
      expect(screen.getByText('XLM / USDC')).toBeTruthy();
      expect(screen.getByText('0.3%')).toBeTruthy();
    });

    it('handles broken icon URL fallbacks independently for both assets in LP mode', () => {
      const { container } = render(
        <AssetBadge
          variant="lp"
          assetCode="AQUA"
          issuer={issuer}
          iconUrl="https://broken.invalid/aqua.png"
          pairAsset={{
            assetCode: 'USDC',
            issuer,
            iconUrl: 'https://broken.invalid/usdc.png',
          }}
          feeBps={30}
        />,
      );

      const aquaImg = screen.getByRole('img', { name: 'AQUA' });
      const usdcImg = screen.getByRole('img', { name: 'USDC' });

      // Breaking primary icon only affects primary, secondary stays rendered
      fireEvent.error(aquaImg);
      expect(screen.queryByRole('img', { name: 'AQUA' })).toBeNull();
      expect(screen.getByRole('img', { name: 'USDC' })).toBeTruthy();
      expect(container.querySelectorAll('.loom-asset-icon-fallback')).toHaveLength(1);
      expect(container.querySelector('.loom-asset-icon-fallback')?.textContent).toBe('A');

      // Breaking secondary icon falls back independently to 'U'
      fireEvent.error(usdcImg);
      expect(screen.queryByRole('img', { name: 'USDC' })).toBeNull();
      const fallbacks = Array.from(container.querySelectorAll('.loom-asset-icon-fallback')).map(
        (el) => el.textContent,
      );
      expect(fallbacks).toEqual(['A', 'U']);
    });

    it('sanitizes untrusted pairAsset icon URLs and BiDi characters in LP mode', () => {
      const { container } = render(
        <AssetBadge
          variant="lp"
          assetCode="XLM"
          pairAsset={{
            assetCode: '\u202EUSDC\u202C',
            issuer,
            iconUrl: 'javascript:alert(1)',
          }}
        />,
      );

      expect(container.querySelector('img')).toBeNull();
      expect(screen.getByText('XLM / USDC')).toBeTruthy();
      expect(container.querySelector('.loom-asset-icon-fallback')?.textContent).toBe('U');
    });

    it('renders SAC variant with SAC chip and truncated C... contract tooltip', () => {
      const { container } = render(
        <AssetBadge
          variant="sac"
          assetCode="USDC"
          contractId={contractId}
          iconUrl="https://example.com/usdc.png"
        />,
      );

      expect(container.querySelector('.loom-asset-badge-sac')).toBeTruthy();
      expect(screen.getByText('USDC')).toBeTruthy();
      expect(screen.getByText('SAC')).toBeTruthy();
      const truncated = `${contractId.slice(0, 4)}...${contractId.slice(-4)}`;
      const contractEl = screen.getByText(truncated);
      expect(contractEl.getAttribute('title')).toBe(contractId);
      expect(screen.queryByText('Native')).toBeNull();
    });

    it.each([
      ['sm', 'light'],
      ['md', 'light'],
      ['lg', 'light'],
      ['sm', 'dark'],
      ['md', 'dark'],
      ['lg', 'dark'],
    ] as const)(
      'renders classic, SAC, and LP badges cleanly at size %s in %s theme with WCAG 2.2 AA compliance',
      async (size, theme) => {
        const { container } = render(
          <div data-loom-theme={theme}>
            <AssetBadge assetCode="XLM" size={size} />
            <AssetBadge variant="sac" assetCode="USDC" contractId={contractId} size={size} />
            <AssetBadge
              variant="lp"
              assetCode="XLM"
              pairAsset={{ assetCode: 'USDC', issuer }}
              feeBps={30}
              size={size}
            />
          </div>,
        );

        expect(container.querySelectorAll(`.loom-asset-badge-${size}`)).toHaveLength(3);
        await expectAccessible(container);
      },
    );
  });
});
