import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  Account,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';
import { SignerProgressTracker, analyzeSignatures } from '../SignerProgressTracker';

const alice = Keypair.random();
const bob = Keypair.random();
const carol = Keypair.random();
const mallory = Keypair.random();

function buildTx(): ReturnType<TransactionBuilder['build']> {
  return new TransactionBuilder(new Account(alice.publicKey(), '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: '10' }))
    .setTimeout(0)
    .build();
}

function xdrSignedBy(...signers: Keypair[]): string {
  const tx = buildTx();
  signers.forEach((s) => tx.sign(s));
  return tx.toXDR();
}

const SIGNERS = [
  { key: alice.publicKey(), weight: 1, label: 'Alice' },
  { key: bob.publicKey(), weight: 1, label: 'Bob' },
  { key: carol.publicKey(), weight: 2, label: 'Carol' },
];

describe('SignerProgressTracker (#59)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('counts only signers with verified signatures and renders the weight progress', () => {
    render(
      <SignerProgressTracker
        xdr={xdrSignedBy(alice, carol)}
        network="testnet"
        signers={SIGNERS}
        requiredWeight={4}
      />,
    );
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('3');
    expect(bar.getAttribute('aria-valuemax')).toBe('4');
    expect(screen.getAllByText('Signed')).toHaveLength(2);
    expect(screen.getAllByText('Pending')).toHaveLength(1);
  });

  it('does not count a signature that only matches the 4-byte hint', () => {
    const tx = buildTx();
    tx.sign(mallory);
    // Forge: keep mallory's valid-looking signature bytes but claim bob's hint.
    tx.signatures[0] = new xdr.DecoratedSignature({
      hint: bob.signatureHint(),
      signature: tx.signatures[0].signature,
    });

    const result = analyzeSignatures(tx.toXDR(), 'testnet', SIGNERS);
    expect(result.verifiedKeys.size).toBe(0);
    expect(result.collectedWeight).toBe(0);
  });

  it('ignores a valid signature from a key that is not listed', () => {
    const result = analyzeSignatures(xdrSignedBy(mallory), 'testnet', SIGNERS);
    expect(result.collectedWeight).toBe(0);
  });

  it('does not double count a signer that is listed twice', () => {
    const result = analyzeSignatures(xdrSignedBy(alice), 'testnet', [
      ...SIGNERS,
      { key: alice.publicKey(), weight: 5 },
    ]);
    expect(result.collectedWeight).toBe(1);
  });

  it('rejects a valid signature for a different network', () => {
    const result = analyzeSignatures(xdrSignedBy(alice), 'mainnet', SIGNERS);
    expect(result.collectedWeight).toBe(0);
  });

  it('keeps Submit disabled below the threshold and never calls onSubmit', () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <SignerProgressTracker
        xdr={xdrSignedBy(alice)}
        network="testnet"
        signers={SIGNERS}
        requiredWeight={2}
        onSubmit={onSubmit}
      />,
    );
    const submit = screen.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('enables Submit once collectedWeight >= requiredWeight and passes the xdr', async () => {
    const envelope = xdrSignedBy(alice, bob);
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <SignerProgressTracker
        xdr={envelope}
        network="testnet"
        signers={SIGNERS}
        requiredWeight={2}
        onSubmit={onSubmit}
      />,
    );
    const submit = screen.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(submit);
    });
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith(envelope);
    expect(await screen.findByText('Transaction submitted.')).toBeTruthy();
  });

  it('surfaces malformed XDR through role="alert" and disables actions', () => {
    render(
      <SignerProgressTracker
        xdr="definitely-not-xdr"
        network="testnet"
        signers={SIGNERS}
        requiredWeight={1}
        onSign={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert').textContent).toMatch(/invalid or malformed/i);
    expect((screen.getByRole('button', { name: 'Submit' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole('button', { name: 'Co-sign' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('shows the error from a failing onSign in role="alert"', async () => {
    const onSign = vi.fn().mockRejectedValue(new Error('Wallet rejected'));
    render(
      <SignerProgressTracker
        xdr={xdrSignedBy(alice)}
        network="testnet"
        signers={SIGNERS}
        requiredWeight={2}
        onSign={onSign}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Co-sign' }));
    });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Wallet rejected'));
  });

  it('exposes a Copy XDR button', () => {
    render(
      <SignerProgressTracker
        xdr={xdrSignedBy(alice)}
        network="testnet"
        signers={SIGNERS}
        requiredWeight={1}
      />,
    );
    expect(screen.getByRole('button', { name: 'Copy transaction XDR' })).toBeTruthy();
  });
});
