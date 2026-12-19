import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AssetBadge } from '../components/AssetBadge';

// Read stylesheets from disk: Vitest stubs CSS imports (including ?raw)
// to empty strings when CSS processing is disabled.
function readCss(name: string): string {
  return readFileSync(join(process.cwd(), 'src', 'components', name), 'utf8');
}

const accountSignerCss = readCss('AccountSignerEditor.css');
const assetBadgeCss = readCss('AssetBadge.css');
const balanceCardCss = readCss('BalanceCard.css');
const qrCss = readCss('QRPaymentRequest.css');
const sorobanCss = readCss('SorobanContractUI.css');
const txHistoryCss = readCss('TransactionHistory.css');

const ALL_CSS: Record<string, string> = {
  AccountSignerEditor: accountSignerCss,
  AssetBadge: assetBadgeCss,
  BalanceCard: balanceCardCss,
  QRPaymentRequest: qrCss,
  SorobanContractUI: sorobanCss,
  TransactionHistory: txHistoryCss,
};

const PHYSICAL =
  /(margin|padding|border)-(left|right)\s*:|text-align\s*:\s*(left|right)\b|(^|[;{\s])(left|right)\s*:/m;

describe('RTL logical properties', () => {
  it('leaves zero directional physical properties in component stylesheets', () => {
    for (const [name, css] of Object.entries(ALL_CSS)) {
      expect(css, name).not.toMatch(PHYSICAL);
    }
  });

  it('isolates StrKeys, hashes, and amounts as LTR', () => {
    expect(assetBadgeCss).toContain('.loom-asset-issuer');
    expect(balanceCardCss).toContain('.loom-balance-amount');
    expect(balanceCardCss).toContain('.loom-balance-key');
    expect(qrCss).toContain('.loom-qr-dest-value');
    expect(qrCss).toContain('.loom-qr-amount');
    expect(accountSignerCss).toContain('.loom-signer-key');
    for (const css of [assetBadgeCss, balanceCardCss, qrCss, accountSignerCss, txHistoryCss]) {
      expect(css).toContain('unicode-bidi: isolate');
      expect(css).toContain('direction: ltr');
    }
  });

  it('keeps issuer StrKeys intact inside a dir=rtl container', () => {
    const issuer = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
    const { container } = render(
      <div dir="rtl" lang="ar">
        <AssetBadge assetCode="USDC" issuer={issuer} />
      </div>,
    );
    expect(container.querySelector('[dir="rtl"]')).not.toBeNull();
    expect(screen.getByText(/USDC/)).toBeTruthy();
    // The full StrKey (or its truncated form) must not be reordered/scrambled.
    const text = container.textContent ?? '';
    expect(text).toContain('USDC');
    expect(text.replace(/\s/g, '')).toContain(issuer.slice(0, 4));
  });
});
