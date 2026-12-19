/**
 * Reflow / long-string guards for WCAG 2.2 SC 1.4.10 (#131).
 *
 * happy-dom has no layout engine, so these tests pin the CSS rules that keep
 * widgets inside their bounds at 320 CSS px (400% zoom) and check the markup
 * that the rules rely on. The layout itself was verified in Chromium at a
 * 320px viewport (see the PR description).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({ callMock: vi.fn() }));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        operations() {
          return {
            forAccount: () => ({ order: () => ({ limit: () => ({ call: state.callMock }) }) }),
          };
        }
      },
    },
  };
});

import { QRPaymentRequest } from '../QRPaymentRequest';
import { TransactionHistory } from '../TransactionHistory';

const COMPONENTS_DIR = resolve(__dirname, '..');

/** Returns the declarations of the first rule whose selector list is exactly `selector`. */
function declarations(file: string, selector: string): Record<string, string> {
  const css = readFileSync(resolve(COMPONENTS_DIR, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? '').split(',').map((s) => s.trim());
    if (selectors.includes(selector)) {
      return Object.fromEntries(
        (match[2] ?? '')
          .split(';')
          .map((d) => d.split(':').map((p) => p.trim()))
          .filter((parts) => parts.length >= 2 && parts[0])
          .map(([prop, ...value]) => [prop as string, value.join(':')]),
      );
    }
  }
  throw new Error(`No rule for ${selector} in ${file}`);
}

const key = Keypair.random().publicKey();

afterEach(() => {
  cleanup();
});

describe('reflow CSS guards', () => {
  it.each([
    // Long error / result / key / amount blocks wrap instead of overflowing.
    ['BalanceCard.css', '.loom-balance-card', { 'overflow-wrap': 'anywhere', 'min-width': '0' }],
    ['BalanceCard.css', '.loom-balance-error', { 'overflow-wrap': 'anywhere' }],
    ['BalanceCard.css', '.loom-balance-key', { 'overflow-wrap': 'anywhere', 'min-width': '0' }],
    ['BalanceCard.css', '.loom-balance-asset', { 'overflow-wrap': 'anywhere', 'min-width': '0' }],
    ['BalanceCard.css', '.loom-balance-amount', { 'overflow-wrap': 'anywhere', 'min-width': '0' }],
    ['BalanceCard.css', '.loom-balance-item', { 'flex-wrap': 'wrap' }],
    ['BalanceCard.css', '.loom-balance-header', { 'flex-wrap': 'wrap' }],
    ['BalanceCard.css', '.loom-balance-key-row', { 'flex-wrap': 'wrap' }],
    [
      'TransactionHistory.css',
      '.loom-tx-history',
      { 'overflow-wrap': 'anywhere', 'min-width': '0' },
    ],
    ['TransactionHistory.css', '.loom-error', { 'overflow-wrap': 'anywhere' }],
    [
      'TransactionHistory.css',
      '.loom-tx-table-wrap',
      { 'overflow-x': 'auto', 'max-width': '100%' },
    ],
    ['QRPaymentRequest.css', '.loom-qr-request', { 'min-width': '0', 'box-sizing': 'border-box' }],
    ['QRPaymentRequest.css', '.loom-qr-error-message', { 'overflow-wrap': 'anywhere' }],
    ['QRPaymentRequest.css', '.loom-qr-details', { 'overflow-wrap': 'anywhere', 'min-width': '0' }],
    ['QRPaymentRequest.css', '.loom-qr-dest-value', { 'overflow-wrap': 'anywhere' }],
    ['QRPaymentRequest.css', '.loom-qr-container', { 'max-width': '100%' }],
    ['AssetBadge.css', '.loom-asset-badge', { 'max-width': '100%', 'min-width': '0' }],
    ['AssetBadge.css', '.loom-asset-info', { 'overflow-wrap': 'anywhere', 'min-width': '0' }],
    [
      'SorobanContractUI.css',
      '.soroban-contract-ui',
      { 'overflow-wrap': 'anywhere', 'min-width': '0' },
    ],
    ['SorobanContractUI.css', '.soroban-contract-ui .error-box', { 'overflow-wrap': 'anywhere' }],
    [
      'SorobanContractUI.css',
      '.soroban-contract-ui .result-box',
      { 'overflow-wrap': 'anywhere', 'white-space': 'pre-wrap' },
    ],
    ['SorobanContractUI.css', '.soroban-contract-ui input', { 'min-width': '0', width: '100%' }],
    ['AccountSignerEditor.css', '.loom-signer-add-row', { 'flex-wrap': 'wrap' }],
    ['AccountSignerEditor.css', '.loom-signer-add-row > :first-child', { 'min-width': '0' }],
  ])('%s %s keeps content inside its bounds', (file, selector, expected) => {
    expect(declarations(file, selector)).toMatchObject(expected);
  });

  it('scales the QR SVG to the container while preserving its aspect ratio', () => {
    expect(declarations('QRPaymentRequest.css', '.loom-qr-container svg')).toMatchObject({
      'max-width': '100%',
      height: 'auto',
    });
    // height: auto only keeps the square shape if the SVG carries a viewBox.
    const { container } = render(<QRPaymentRequest destination={key} size={600} />);
    const svg = container.querySelector('.loom-qr-container svg');
    const viewBox = svg?.getAttribute('viewBox')?.split(' ').map(Number) ?? [];
    expect(viewBox).toHaveLength(4);
    expect(viewBox[2]).toBe(viewBox[3]);
    expect(svg?.getAttribute('width')).toBe('600');
  });

  it('renders 56-char keys, long memos and long error text inside wrapping containers', () => {
    render(
      <QRPaymentRequest
        destination={key}
        amount="922337203685.4775807"
        memo="ABCDEFGHIJKLMNOPQRSTUVWXYZ12"
      />,
    );
    expect(
      screen.getByText('ABCDEFGHIJKLMNOPQRSTUVWXYZ12').closest('.loom-qr-details'),
    ).not.toBeNull();
    cleanup();
    render(<QRPaymentRequest destination={key} assetCode="LONGASSETCOD" />);
    const alert = screen.getByRole('alert');
    expect(alert.querySelector('.loom-qr-error-message')?.textContent).toContain('LONGASSETCOD');
  });

  it('exposes the horizontally scrollable transaction table as a focusable, labelled region', async () => {
    state.callMock.mockResolvedValueOnce({
      records: [
        {
          id: '1',
          type: 'payment',
          created_at: '2026-12-01T10:00:00Z',
          source_account: key,
          from: key,
          to: Keypair.random().publicKey(),
          amount: '922337203685.4775807',
          asset_type: 'credit_alphanum12',
          asset_code: 'LONGASSETCOD',
        },
      ],
    });
    render(<TransactionHistory publicKey={key} />);
    await act(async () => {});
    const region = screen.getByRole('region', { name: 'Recent transactions table' });
    expect(region.className).toBe('loom-tx-table-wrap');
    expect(region.tabIndex).toBe(0);
    expect(region.querySelector('table')).not.toBeNull();
  });
});
