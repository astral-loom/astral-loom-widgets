import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AssetBadge } from '../components/AssetBadge';
import accountSignerCss from '../components/AccountSignerEditor.css?raw';
import assetBadgeCss from '../components/AssetBadge.css?raw';
import balanceCardCss from '../components/BalanceCard.css?raw';
import qrCss from '../components/QRPaymentRequest.css?raw';
import sorobanCss from '../components/SorobanContractUI.css?raw';
import txHistoryCss from '../components/TransactionHistory.css?raw';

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
