import {
  Keypair,
  StrKey,
  Account,
  Asset,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

export const account = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1)).publicKey();
export const issuer = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(2)).publicKey();
export const contract = StrKey.encodeContract(new Uint8Array(32).fill(3));
export const timestamp = '2026-01-15T12:00:00Z';
export const balances = [
  { asset_type: 'native', balance: '1250.5000000', selling_liabilities: '0.0000000' },
  {
    asset_type: 'credit_alphanum4',
    asset_code: 'USDC',
    asset_issuer: issuer,
    balance: '42.0000000',
    limit: '1000.0000000',
    buying_liabilities: '0.0000000',
    selling_liabilities: '0.0000000',
  },
];
export const fees = {
  last_ledger_base_fee: '100',
  ledger_capacity_usage: '0.5',
  fee_charged: { p50: '100', p70: '200', p95: '500' },
  max_fee: { p90: '500' },
};
export const envelope = (amount: string) =>
  new TransactionBuilder(new Account(account, '100'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.payment({ destination: issuer, asset: Asset.native(), amount }))
    .setTimebounds(0, 1800000000)
    .build()
    .toXDR();

export const poolId = 'a'.repeat(64);
export const fixtureNames = [
  'BalanceCard',
  'TransactionHistory',
  'QRPaymentRequest',
  'AssetBadge',
  'AssetVerificationBadge',
  'AssetSelector',
  'SessionTimeoutNotice',
  'ClaimableBalancesList',
  'LiquidityPoolCard',
  'SorobanContractUI',
  'AccountSignerEditor',
  'StellarErrorAlert',
  'StellarPassphraseBadge',
  'SignerProgressTracker',
  'EmbedGenerator',
  'ContractMethodSelector',
  'LoomLocaleProvider',
  'LoomThemeProvider',
  'SorobanRestoreBanner',
  'SorobanAuthTree',
  'ScValTreeViewer',
  'TransactionSimulatorCard',
  'OfflineNotice',
  'ConfirmTransactionModal',
  'WalletConnectButton',
  'AssetVerificationBadge',
  'AccountAvatar',
  'SacTokenCard',
  'KeypairGeneratorWidget',
  'OrderbookViewer',
  'Sep7UriPreview',
  'PaymentReceiptCard',
  'AddressInput',
  'QRPaymentScanner',
] as const;
