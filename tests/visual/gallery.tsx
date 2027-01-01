import React from 'react';
import { createRoot } from 'react-dom/client';
import * as widgets from '../../src/index';
import {
  BalanceCard,
  TransactionHistory,
  QRPaymentRequest,
  AssetBadge,
  AssetVerificationBadge,
  AssetSelector,
  SessionTimeoutNotice,
  ClaimableBalancesList,
  LiquidityPoolCard,
  SorobanContractUI,
  AccountSignerEditor,
  StellarErrorAlert,
  StellarPassphraseBadge,
  SignerProgressTracker,
  EmbedGenerator,
  ContractMethodSelector,
  LoomLocaleProvider,
  LoomThemeProvider,
  SorobanRestoreBanner,
  SorobanAuthTree,
  ScValTreeViewer,
  TransactionSimulatorCard,
  OfflineNotice,
  ConfirmTransactionModal,
  WalletConnectButton,
  AccountAvatar,
  SacTokenCard,
  KeypairGeneratorWidget,
  OrderbookViewer,
  Sep7UriPreview,
  PaymentReceiptCard,
  AddressInput,
  QRPaymentScanner,
} from '../../src/index';
import { account, issuer, contract, poolId, envelope, timestamp, fixtureNames } from './fixtures';
import './gallery.css';

const noop = () => undefined;
const horizon = 'https://horizon-testnet.stellar.org';
const rpc = 'https://soroban-testnet.stellar.org';
const requestedTheme = new URLSearchParams(location.search).get('theme');
const theme =
  requestedTheme === 'dark' || requestedTheme === 'high-contrast' ? requestedTheme : 'light';
document.documentElement.dataset.loomTheme = theme;

function ModalFixture() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Review transaction
      </button>
      <ConfirmTransactionModal
        isOpen={open}
        xdr={envelope('12.5')}
        network="testnet"
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

const examples: Record<(typeof fixtureNames)[number], React.ReactElement> = {
  BalanceCard: <BalanceCard publicKey={account} horizonUrl={horizon} />,
  TransactionHistory: <TransactionHistory publicKey={account} horizonUrl={horizon} />,
  QRPaymentRequest: (
    <QRPaymentRequest destination={account} amount="12.5" memo="Invoice 42" size={180} />
  ),
  AssetBadge: <AssetBadge assetCode="USDC" issuer={issuer} />,
  AssetVerificationBadge: (
    <AssetVerificationBadge
      assetCode="USDC"
      issuer={issuer}
      network="testnet"
      horizonUrl={horizon}
    />
  ),
  AssetSelector: (
    <AssetSelector assets={[{ code: 'XLM' }, { code: 'USDC', issuer }]} onChange={noop} />
  ),
  SessionTimeoutNotice: <SessionTimeoutNotice reason="expired" onReconnect={noop} />,
  ClaimableBalancesList: <ClaimableBalancesList publicKey={account} horizonUrl={horizon} />,
  LiquidityPoolCard: (
    <LiquidityPoolCard poolId={poolId} horizonUrl={horizon} userShares="10.0000000" />
  ),
  SorobanContractUI: (
    <SorobanContractUI contractId={contract} rpcUrl={rpc} initialMethod="balance" />
  ),
  AccountSignerEditor: (
    <AccountSignerEditor
      currentSigners={[{ key: issuer, weight: 1 }]}
      currentThresholds={{ masterWeight: 1, lowThreshold: 1, medThreshold: 1, highThreshold: 1 }}
      onSubmit={noop}
    />
  ),
  StellarErrorAlert: <StellarErrorAlert error={new Error('Fixture network error')} />,
  StellarPassphraseBadge: <StellarPassphraseBadge network="testnet" />,
  SignerProgressTracker: (
    <SignerProgressTracker
      xdr={envelope('1')}
      network="testnet"
      signers={[
        { key: account, weight: 1, label: 'Treasurer' },
        { key: issuer, weight: 1, label: 'Director' },
      ]}
      requiredWeight={2}
    />
  ),
  EmbedGenerator: (
    <EmbedGenerator initialWidget="AssetBadge" initialTheme={theme === 'dark' ? 'dark' : 'light'} />
  ),
  ContractMethodSelector: (
    <ContractMethodSelector
      methods={[
        { name: 'balance', inputs: [{ name: 'owner', type: 'address' }], outputs: ['i128'] },
        { name: 'transfer', inputs: [], outputs: [] },
      ]}
      onSelect={noop}
    />
  ),
  LoomLocaleProvider: (
    <LoomLocaleProvider locale="en-US">
      <AssetBadge assetCode="XLM" />
    </LoomLocaleProvider>
  ),
  LoomThemeProvider: (
    <LoomThemeProvider theme={theme === 'high-contrast' ? 'high-contrast' : theme}>
      <AssetBadge assetCode="XLM" />
    </LoomThemeProvider>
  ),
  SorobanRestoreBanner: <SorobanRestoreBanner minResourceFee="250000" archivedKeysCount={2} />,
  SorobanAuthTree: <SorobanAuthTree entries={[]} network="testnet" />,
  ScValTreeViewer: <ScValTreeViewer value="" />,
  TransactionSimulatorCard: <TransactionSimulatorCard network="testnet" />,
  OfflineNotice: <OfflineNotice />,
  ConfirmTransactionModal: <ModalFixture />,
  WalletConnectButton: (
    <WalletConnectButton
      adapter={{ connect: async () => account, getPublicKey: async () => null }}
    />
  ),
  AccountAvatar: <AccountAvatar address={account} size={48} />,
  SacTokenCard: <SacTokenCard contractId={contract} rpcUrl={rpc} />,
  KeypairGeneratorWidget: <KeypairGeneratorWidget network="testnet" />,
  OrderbookViewer: (
    <OrderbookViewer
      selling={{ code: 'XLM' }}
      buying={{ code: 'USDC', issuer }}
      horizonUrl={horizon}
      limit={3}
    />
  ),
  Sep7UriPreview: (
    <Sep7UriPreview
      uri={`web+stellar:pay?destination=${account}&amount=12.5&memo=Invoice+42&network_passphrase=Test+SDF+Network+%3B+September+2015`}
      network="testnet"
    />
  ),
  PaymentReceiptCard: (
    <PaymentReceiptCard
      hash={'b'.repeat(64)}
      status="success"
      network="testnet"
      from={account}
      to={issuer}
      amount="12.5000000"
      assetCode="XLM"
      feeStroops="100"
      ledger={1000}
      timestamp={timestamp}
    />
  ),
  AddressInput: <AddressInput value={account} label="Recipient address" />,
  QRPaymentScanner: <QRPaymentScanner onScan={noop} defaultMode="paste" />,
};

// Match the public component-coverage convention used by the SSR test.
const exportedComponents = Object.keys(widgets).filter(
  (name) => /^[A-Z]/.test(name) && typeof (widgets as Record<string, unknown>)[name] === 'function',
);
const missing = exportedComponents.filter((name) => !Object.hasOwn(examples, name));
if (missing.length) throw new Error('Missing visual fixtures: ' + missing.join(', '));

createRoot(document.getElementById('root')!).render(
  <main className="gallery" aria-label="Visual widget gallery">
    {fixtureNames.map((name) => (
      <section className="fixture" data-testid={name} key={name} aria-label={name}>
        <h2>{name}</h2>
        {examples[name]}
      </section>
    ))}
  </main>,
);
