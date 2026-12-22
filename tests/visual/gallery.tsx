import React from 'react';
import { createRoot } from 'react-dom/client';
import * as widgets from '../../src/index';
import {
  BalanceCard,
  TransactionHistory,
  QRPaymentRequest,
  AssetBadge,
  SorobanContractUI,
  AccountSignerEditor,
  SignerProgressTracker,
  EmbedGenerator,
  ContractMethodSelector,
  LoomLocaleProvider,
  AssetSelector,
  SessionTimeoutNotice,
  ClaimableBalancesList,
  LiquidityPoolCard,
  StellarErrorAlert,
  StellarPassphraseBadge,
  ConfirmTransactionModal,
} from '../../src/index';
import { account, issuer, contract, envelope, fixtureNames, poolId } from './fixtures';
import './gallery.css';

const noop = () => undefined;
const horizon = 'https://horizon-testnet.stellar.org';
const rpc = 'https://soroban-testnet.stellar.org';
const requestedTheme = new URLSearchParams(location.search).get('theme');
const theme = requestedTheme === 'dark' || requestedTheme === 'high-contrast' ? requestedTheme : 'light';
document.documentElement.dataset.loomTheme = theme;

function ModalFixture() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Review transaction</button>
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
  QRPaymentRequest: <QRPaymentRequest destination={account} amount="12.5" memo="Invoice 42" size={180} />,
  AssetBadge: <AssetBadge assetCode="USDC" issuer={issuer} />,
  SorobanContractUI: <SorobanContractUI contractId={contract} rpcUrl={rpc} initialMethod="balance" />,
  AccountSignerEditor: (
    <AccountSignerEditor
      currentSigners={[{ key: issuer, weight: 1 }]}
      currentThresholds={{ masterWeight: 1, lowThreshold: 1, medThreshold: 1, highThreshold: 1 }}
      onSubmit={noop}
    />
  ),
  SignerProgressTracker: (
    <SignerProgressTracker
      xdr={envelope('1')}
      network="testnet"
      signers={[{ key: account, weight: 1, label: 'Treasurer' }, { key: issuer, weight: 1, label: 'Director' }]}
      requiredWeight={2}
    />
  ),
  EmbedGenerator: <EmbedGenerator initialWidget="AssetBadge" initialTheme={theme === 'dark' ? 'dark' : 'light'} />,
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
  AssetSelector: (
    <AssetSelector
      assets={[{ code: 'XLM', name: 'Stellar Lumens' }, { code: 'USDC', issuer, verified: true }]}
      value={{ code: 'XLM' }}
      onChange={noop}
    />
  ),
  SessionTimeoutNotice: <SessionTimeoutNotice reason="expired" onReconnect={noop} onDismiss={noop} />,
  ClaimableBalancesList: <ClaimableBalancesList publicKey={account} horizonUrl={horizon} onClaim={async () => undefined} />,
  LiquidityPoolCard: <LiquidityPoolCard poolId={poolId} horizonUrl={horizon} userShares="10" onDeposit={noop} onWithdraw={noop} />,
  StellarErrorAlert: <StellarErrorAlert error={new Error('op_underfunded')} onRetry={noop} onDismiss={noop} />,
  StellarPassphraseBadge: <StellarPassphraseBadge network="testnet" />,
  ConfirmTransactionModal: <ModalFixture />,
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
