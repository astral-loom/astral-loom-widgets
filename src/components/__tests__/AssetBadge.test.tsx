import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { AssetBadge } from '../AssetBadge';

const issuer = Keypair.random().publicKey();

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
});
