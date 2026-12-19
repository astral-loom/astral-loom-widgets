import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import {
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  xdr,
} from '@stellar/stellar-sdk';
import { XdrInspector } from '../XdrInspector';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SOURCE_KEYPAIR = Keypair.random();
const DEST_KEYPAIR = Keypair.random();
const FEE_KEYPAIR = Keypair.random();

function buildV1EnvelopeXdr(): string {
  const account = new Account(SOURCE_KEYPAIR.publicKey(), '100');
  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: DEST_KEYPAIR.publicKey(),
        asset: Asset.native(),
        amount: '10',
      }),
    )
    .setTimeout(30)
    .build();
  tx.sign(SOURCE_KEYPAIR);
  return tx.toXDR();
}

function buildV0EnvelopeXdr(): string {
  const txV0 = new xdr.TransactionV0({
    sourceAccountEd25519: SOURCE_KEYPAIR.rawPublicKey(),
    fee: 100,
    seqNum: xdr.Int64.fromString('42'),
    timeBounds: null,
    memo: xdr.Memo.memoNone(),
    operations: [],
    ext: xdr.TransactionV0Ext.v0(),
  });
  const env = xdr.TransactionEnvelope.envelopeTypeTxV0(
    new xdr.TransactionV0Envelope({
      tx: txV0,
      signatures: [],
    }),
  );
  return env.toXDR('base64');
}

function buildFeeBumpEnvelopeXdr(): string {
  const account = new Account(SOURCE_KEYPAIR.publicKey(), '200');
  const inner = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: DEST_KEYPAIR.publicKey(),
        asset: Asset.native(),
        amount: '5',
      }),
    )
    .setTimeout(30)
    .build();
  inner.sign(SOURCE_KEYPAIR);

  const feeBump = TransactionBuilder.buildFeeBumpTransaction(
    FEE_KEYPAIR.publicKey(),
    '500',
    inner,
    Networks.TESTNET,
  );
  feeBump.sign(FEE_KEYPAIR);
  return feeBump.toXDR();
}

function buildSorobanEnvelopeXdr(): string {
  const account = new Account(SOURCE_KEYPAIR.publicKey(), '300');
  const tx = new TransactionBuilder(account, {
    fee: '1000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.extendFootprintTtl({
        extendTo: 1000,
      }),
    )
    .setTimeout(30)
    .build();
  return tx.toXDR();
}

function buildTransactionResultXdr(): string {
  const opRes = xdr.OperationResult.opInner(
    xdr.OperationResultTr.payment(xdr.PaymentResult.paymentSuccess()),
  );
  const res = new xdr.TransactionResult({
    feeCharged: xdr.Int64.fromString('100'),
    result: xdr.TransactionResultResult.txSuccess([opRes]),
    ext: xdr.TransactionResultExt.v0(),
  });
  return res.toXDR('base64');
}

function buildTransactionMetaV3Xdr(): string {
  const sorobanMeta = new xdr.SorobanTransactionMeta({
    ext: xdr.SorobanTransactionMetaExt.v0(),
    events: [],
    returnValue: xdr.ScVal.scvVoid(),
    diagnosticEvents: [],
  });
  const v3 = new xdr.TransactionMetaV3({
    ext: xdr.ExtensionPoint.v0(),
    txChangesBefore: [],
    operations: [],
    txChangesAfter: [],
    sorobanMeta,
  });
  const meta = xdr.TransactionMeta.v3(v3);
  return meta.toXDR('base64');
}

function buildBigIntScValXdr(): string {
  const val = nativeToScVal(123456789012345678901234567890n, { type: 'i128' });
  return val.toXDR('base64');
}

describe('XdrInspector', () => {
  it('auto-detects and decodes a v1 TransactionEnvelope', () => {
    const envXdr = buildV1EnvelopeXdr();
    render(<XdrInspector xdr={envXdr} network="testnet" />);

    expect(screen.getByTestId('xdr-detected-type').textContent).toBe('TransactionEnvelope');
    expect(screen.getByText('envelopeTypeTx')).toBeTruthy();
    expect(screen.getByText(SOURCE_KEYPAIR.publicKey())).toBeTruthy();
    expect(screen.getByText('101')).toBeTruthy();
    expect(screen.getByText(/100 stroops/)).toBeTruthy();
    expect(screen.getByText('payment')).toBeTruthy();
  });

  it('decodes a v0 TransactionEnvelope', () => {
    const envXdr = buildV0EnvelopeXdr();
    render(<XdrInspector xdr={envXdr} xdrType="TransactionEnvelope" />);

    expect(screen.getByText('envelopeTypeTxV0')).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();
  });

  it('decodes a FeeBump TransactionEnvelope', () => {
    const envXdr = buildFeeBumpEnvelopeXdr();
    render(<XdrInspector xdr={envXdr} />);

    expect(screen.getByText('envelopeTypeTxFeeBump')).toBeTruthy();
    expect(screen.getByText(FEE_KEYPAIR.publicKey())).toBeTruthy();
    expect(screen.getByText(SOURCE_KEYPAIR.publicKey())).toBeTruthy();
  });

  it('decodes a Soroban TransactionEnvelope and displays the Soroban badge', () => {
    const envXdr = buildSorobanEnvelopeXdr();
    render(<XdrInspector xdr={envXdr} />);

    expect(screen.getByText('Soroban')).toBeTruthy();
    expect(screen.getByText('extendFootprintTtl')).toBeTruthy();
  });

  it('auto-detects and decodes a TransactionResult', () => {
    const resXdr = buildTransactionResultXdr();
    render(<XdrInspector xdr={resXdr} />);

    expect(screen.getByTestId('xdr-detected-type').textContent).toBe('TransactionResult');
    expect(screen.getByText('txSuccess')).toBeTruthy();
    expect(screen.getByText('payment: paymentSuccess')).toBeTruthy();
  });

  it('auto-detects and decodes a TransactionMeta v3 with Soroban meta', () => {
    const metaXdr = buildTransactionMetaV3Xdr();
    render(<XdrInspector xdr={metaXdr} />);

    expect(screen.getByTestId('xdr-detected-type').textContent).toBe('TransactionMeta');
    expect(screen.getByText('v3')).toBeTruthy();
    expect(screen.getByText('Present')).toBeTruthy();
  });

  it('decodes ScVal with BigInt fields cleanly without serialization errors', () => {
    const scValXdr = buildBigIntScValXdr();
    render(<XdrInspector xdr={scValXdr} xdrType="ScVal" />);

    expect(screen.getByTestId('xdr-detected-type').textContent).toBe('ScVal');
    expect(screen.getByText('scvI128')).toBeTruthy();
    expect(screen.getByText('123456789012345678901234567890')).toBeTruthy();
  });

  it('switches to JSON Tree tab, filters nodes, and copies JSON', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const resXdr = buildTransactionResultXdr();
    render(<XdrInspector xdr={resXdr} />);

    const jsonTab = screen.getByRole('tab', { name: 'JSON Tree' });
    fireEvent.click(jsonTab);

    expect(jsonTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tree')).toBeTruthy();

    const searchInput = screen.getByPlaceholderText('Filter keys or values...');
    fireEvent.change(searchInput, { target: { value: 'feeCharged' } });
    expect(screen.getByText(/feeCharged/)).toBeTruthy();

    const copyBtn = screen.getByRole('button', { name: 'Copy decoded JSON to clipboard' });
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(screen.getByText('Copied JSON!')).toBeTruthy();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0]?.[0] as string;
    expect(copied).toContain('feeCharged');
  });

  it('supports keyboard navigation between Overview and JSON Tree tabs', () => {
    const resXdr = buildTransactionResultXdr();
    render(<XdrInspector xdr={resXdr} />);

    const overviewTab = screen.getByRole('tab', { name: 'Overview' });
    fireEvent.keyDown(overviewTab, { key: 'ArrowRight' });

    const jsonTab = screen.getByRole('tab', { name: 'JSON Tree' });
    expect(jsonTab.getAttribute('aria-selected')).toBe('true');
  });

  it('displays actionable parse errors in role="alert" for invalid XDR', () => {
    render(<XdrInspector xdr="not-valid-base64!!!" />);

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Unable to decode XDR');
  });

  it('displays type-specific parse error when explicit xdrType fails', () => {
    render(<XdrInspector xdr="not-valid-base64!!!" xdrType="TransactionEnvelope" />);

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Failed to decode as TransactionEnvelope');
  });

  it('supports interactive paste-and-decode mode and Clear button', () => {
    const resXdr = buildTransactionResultXdr();
    render(<XdrInspector />);

    expect(screen.getByText(/Paste a base64 XDR string/)).toBeTruthy();

    const textarea = screen.getByLabelText('Base64 XDR');
    fireEvent.change(textarea, { target: { value: resXdr } });

    expect(screen.getByTestId('xdr-detected-type').textContent).toBe('TransactionResult');

    const clearBtn = screen.getByRole('button', { name: 'Clear' });
    fireEvent.click(clearBtn);

    expect(screen.getByText(/Paste a base64 XDR string/)).toBeTruthy();
  });

  it('hides input controls in readOnly mode', () => {
    const resXdr = buildTransactionResultXdr();
    render(<XdrInspector xdr={resXdr} readOnly />);

    expect(screen.queryByLabelText('Base64 XDR')).toBeNull();
    expect(screen.queryByLabelText('Type')).toBeNull();
    expect(screen.getByText('txSuccess')).toBeTruthy();
  });
});
