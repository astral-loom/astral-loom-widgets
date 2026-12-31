// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import React from 'react';
import * as widgets from '../index';
import { BalanceCard } from '../components/BalanceCard';
import { TransactionHistory } from '../components/TransactionHistory';
import { QRPaymentRequest } from '../components/QRPaymentRequest';
import { QRPaymentScanner } from '../components/QRPaymentScanner';
import { AssetBadge } from '../components/AssetBadge';
import { SorobanContractUI } from '../components/SorobanContractUI';
import { SacTokenCard } from '../components/SacTokenCard';
import { AccountSignerEditor } from '../components/AccountSignerEditor';
import { SignerProgressTracker } from '../components/SignerProgressTracker';
import { LoomLocaleProvider } from '../i18n/LoomLocaleProvider';
import { LoomThemeProvider } from '../theme/LoomThemeProvider';
import { EmbedGenerator } from '../components/EmbedGenerator';
import { AddressInput } from '../components/AddressInput';
import { AccountAvatar } from '../components/AccountAvatar';
import { StellarErrorAlert } from '../components/StellarErrorAlert';
import { StellarPassphraseBadge } from '../components/StellarPassphraseBadge';
import { ContractMethodSelector } from '../components/ContractMethodSelector';
import { AssetSelector } from '../components/AssetSelector';
import { SessionTimeoutNotice } from '../components/SessionTimeoutNotice';
import { ClaimableBalancesList } from '../components/ClaimableBalancesList';
import { LiquidityPoolCard } from '../components/LiquidityPoolCard';
import { SorobanRestoreBanner } from '../components/SorobanRestoreBanner';
import { SorobanAuthTree } from '../components/SorobanAuthTree';
import { ScValTreeViewer } from '../components/ScValTreeViewer';
import { TransactionSimulatorCard } from '../components/TransactionSimulatorCard';
import { ConfirmTransactionModal } from '../components/ConfirmTransactionModal';
import { WalletConnectButton } from '../components/WalletConnectButton';
import { OfflineNotice } from '../components/OfflineNotice';
import { AssetVerificationBadge } from '../components/AssetVerificationBadge';

/**
 * Valid StrKey values used across the SSR cases. They are hard-coded so the
 * suite exercises rendering only (no Horizon / Soroban RPC traffic).
 */
const PUBLIC_KEY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const CONTRACT_ID = 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR';
const ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

/** Every prop set below is deliberately the smallest valid one for the widget. */
import {
  KeypairGeneratorWidget,
  OrderbookViewer,
  PaymentReceiptCard,
  Sep7UriPreview,
} from '../index';

const cases: Array<{ name: string; element: React.ReactElement }> = [
  { name: 'AddressInput', element: <AddressInput value={PUBLIC_KEY} /> },
  { name: 'KeypairGeneratorWidget', element: <KeypairGeneratorWidget /> },
  {
    name: 'OrderbookViewer (invalid asset, so no network)',
    element: <OrderbookViewer selling={{ code: 'XLM' }} buying={{ code: 'USDC' }} />,
  },
  {
    name: 'Sep7UriPreview',
    element: <Sep7UriPreview uri={`web+stellar:pay?destination=${PUBLIC_KEY}&amount=1`} />,
  },
  { name: 'Sep7UriPreview (malformed)', element: <Sep7UriPreview uri="not a uri" /> },
  {
    name: 'PaymentReceiptCard (invalid hash)',
    element: <PaymentReceiptCard txHash="not-a-hash" network="testnet" />,
  },
  { name: 'BalanceCard', element: <BalanceCard publicKey={PUBLIC_KEY} /> },
  {
    name: 'BalanceCard (retryOnReconnect)',
    element: <BalanceCard publicKey={PUBLIC_KEY} retryOnReconnect />,
  },
  {
    name: 'TransactionHistory (retryOnReconnect)',
    element: <TransactionHistory publicKey={PUBLIC_KEY} retryOnReconnect />,
  },
  { name: 'OfflineNotice', element: <OfflineNotice /> },
  { name: 'BalanceCard (missing key)', element: <BalanceCard publicKey="" /> },
  { name: 'BalanceCard (invalid key)', element: <BalanceCard publicKey="not-a-key" /> },
  { name: 'TransactionHistory', element: <TransactionHistory publicKey={PUBLIC_KEY} /> },
  { name: 'TransactionHistory (missing key)', element: <TransactionHistory publicKey="" /> },
  { name: 'QRPaymentRequest', element: <QRPaymentRequest destination={PUBLIC_KEY} /> },
  {
    name: 'QRPaymentRequest (full request)',
    element: (
      <QRPaymentRequest
        destination={PUBLIC_KEY}
        amount="12.5"
        assetCode="USDC"
        assetIssuer={ISSUER}
        memo="invoice 42"
      />
    ),
  },
  {
    name: 'QRPaymentRequest (invalid address)',
    element: <QRPaymentRequest destination="GBAD" />,
  },
  { name: 'AssetBadge (native)', element: <AssetBadge assetCode="XLM" /> },
  { name: 'AssetBadge (issued)', element: <AssetBadge assetCode="USDC" issuer={ISSUER} /> },
  { name: 'AccountAvatar', element: <AccountAvatar address={PUBLIC_KEY} /> },
  { name: 'SorobanContractUI', element: <SorobanContractUI contractId={CONTRACT_ID} /> },
  { name: 'SacTokenCard', element: <SacTokenCard contractId={CONTRACT_ID} /> },
  {
    name: 'AccountSignerEditor',
    element: (
      <AccountSignerEditor
        currentSigners={[]}
        currentThresholds={{ masterWeight: 1, lowThreshold: 1, medThreshold: 1, highThreshold: 1 }}
        onSubmit={() => undefined}
      />
    ),
  },
  {
    name: 'AccountSignerEditor (disabled)',
    element: (
      <AccountSignerEditor
        currentSigners={[{ key: PUBLIC_KEY, weight: 1 }]}
        currentThresholds={{ masterWeight: 1, lowThreshold: 0, medThreshold: 0, highThreshold: 0 }}
        onSubmit={() => undefined}
        disabled
      />
    ),
  },
  {
    name: 'SignerProgressTracker',
    element: (
      <SignerProgressTracker
        xdr="not-valid-xdr"
        network="testnet"
        signers={[{ key: PUBLIC_KEY, weight: 1 }]}
        requiredWeight={1}
      />
    ),
  },
  {
    name: 'LoomLocaleProvider',
    element: (
      <LoomLocaleProvider>
        <span className="loom-locale-child">hello</span>
      </LoomLocaleProvider>
    ),
  },
  {
    name: 'LoomThemeProvider',
    element: (
      <LoomThemeProvider theme="system">
        <span className="loom-theme-child">hello</span>
      </LoomThemeProvider>
    ),
  },
  {
    name: 'EmbedGenerator',
    element: <EmbedGenerator initialWidget="AssetBadge" initialTheme="dark" />,
  },
  {
    name: 'StellarErrorAlert',
    element: <StellarErrorAlert error={new Error('SSR-safe error')} />,
  },
  {
    name: 'StellarPassphraseBadge',
    element: <StellarPassphraseBadge network="testnet" />,
  },
  {
    name: 'ContractMethodSelector',
    element: <ContractMethodSelector methods={[]} onSelect={() => undefined} />,
  },
  {
    name: 'AssetSelector',
    element: <AssetSelector assets={[{ code: 'XLM' }]} onChange={() => undefined} />,
  },
  {
    name: 'SessionTimeoutNotice',
    element: <SessionTimeoutNotice reason="expired" onReconnect={() => undefined} />,
  },
  {
    name: 'ClaimableBalancesList',
    element: <ClaimableBalancesList publicKey={PUBLIC_KEY} />,
  },
  {
    name: 'LiquidityPoolCard',
    element: <LiquidityPoolCard poolId={'a'.repeat(64)} />,
  },
  {
    name: 'SorobanRestoreBanner',
    element: <SorobanRestoreBanner minResourceFee="250000" archivedKeysCount={2} />,
  },
  {
    name: 'SorobanAuthTree',
    element: <SorobanAuthTree entries={[]} network="testnet" />,
  },
  {
    name: 'ScValTreeViewer',
    element: <ScValTreeViewer value="" />,
  },
  {
    name: 'TransactionSimulatorCard',
    element: <TransactionSimulatorCard network="testnet" />,
  },
  {
    name: 'ConfirmTransactionModal',
    element: (
      <ConfirmTransactionModal
        isOpen
        xdr="not-valid-xdr"
        network="testnet"
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />
    ),
  },
  {
    name: 'WalletConnectButton',
    element: (
      <WalletConnectButton adapter={{ connect: async () => '', getPublicKey: async () => null }} />
    ),
  },
  {
    name: 'AssetVerificationBadge (native)',
    element: <AssetVerificationBadge assetCode="XLM" />,
  },
  {
    name: 'AssetVerificationBadge (issued)',
    element: <AssetVerificationBadge assetCode="USDC" issuer={ISSUER} />,
  },
  {
    name: 'QRPaymentScanner',
    element: <QRPaymentScanner onScan={() => undefined} defaultMode="paste" />,
  },
];

describe('server rendering (no browser globals)', () => {
  it('runs in a pure node environment', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
    expect(typeof localStorage).toBe('undefined');
  });

  it.each(cases)('renders $name to non-empty html', ({ element }) => {
    const html = renderToString(element);

    expect(typeof html).toBe('string');
    expect(html.length).toBeGreaterThan(0);
    expect(html).toMatch(/class="/);
  });

  it.each(cases)('renders $name identically twice (no hydration mismatch)', ({ element }) => {
    expect(renderToString(element)).toBe(renderToString(element));
  });

  it('renders the expected static content for each widget', () => {
    expect(renderToString(<BalanceCard publicKey={PUBLIC_KEY} />)).toContain('Account Balance');
    expect(renderToString(<TransactionHistory publicKey={PUBLIC_KEY} />)).toContain(
      'Recent Transactions',
    );
    expect(renderToString(<AssetBadge assetCode="XLM" />)).toContain('XLM');
    expect(renderToString(<SorobanContractUI contractId={CONTRACT_ID} />)).toContain(
      CONTRACT_ID.substring(0, 8),
    );
  });

  it('renders the empty and invalid states without throwing', () => {
    // Data fetching lives in `useEffect`, so server rendering shows the neutral
    // empty state; the same markup is produced by the first client render.
    expect(renderToString(<BalanceCard publicKey="" />)).toContain('No balances found.');
    expect(renderToString(<TransactionHistory publicKey="" />)).toContain('No public key provided');
    expect(renderToString(<QRPaymentRequest destination="GBAD" />)).toContain(
      'Invalid Stellar address',
    );
  });

  it('keeps useId output deterministic across renders', () => {
    const first = renderToString(<SorobanContractUI contractId={CONTRACT_ID} />);
    const second = renderToString(<SorobanContractUI contractId={CONTRACT_ID} />);
    const extractIds = (html: string) =>
      Array.from(html.matchAll(/id="([^"]+)"/g)).map((m) => m[1]);

    const ids = extractIds(first);

    expect(ids.length).toBeGreaterThan(0);
    expect(extractIds(second)).toEqual(ids);
  });
});

describe('SSR export coverage', () => {
  /**
   * Guards the suite itself: a new widget exported from `src/index.ts` without
   * an SSR case above would otherwise silently skip server rendering.
   */
  const covered = new Set(cases.map(({ name }) => name.split(' ')[0]));

  it('has an SSR case for every exported component', () => {
    const componentExports = Object.keys(widgets).filter(
      (name) =>
        /^[A-Z]/.test(name) && typeof (widgets as Record<string, unknown>)[name] === 'function',
    );

    expect(componentExports.length).toBeGreaterThan(0);
    expect(componentExports.filter((name) => !covered.has(name))).toEqual([]);
  });
});
