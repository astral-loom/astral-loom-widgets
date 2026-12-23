import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Account,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
} from '@stellar/stellar-sdk';
import { ConfirmTransactionModal } from '../ConfirmTransactionModal';

const source = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1)).publicKey();
const destination = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(2)).publicKey();

function envelope(operations: ReturnType<typeof Operation.payment>[], infinite = false) {
  const builder = new TransactionBuilder(new Account(source, '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  });
  operations.forEach((operation) => builder.addOperation(operation));
  return builder.setTimeout(infinite ? 0 : 300).build().toXDR();
}

function mount(value: string, onConfirm = vi.fn(), onCancel = vi.fn()) {
  const props = { isOpen: true, xdr: value, network: 'testnet' as const, onConfirm, onCancel };
  return { ...render(<ConfirmTransactionModal {...props} />), props, onConfirm, onCancel };
}

describe('ConfirmTransactionModal', () => {
  afterEach(cleanup);

  it('reviews payment details before confirmation', async () => {
    const amount = '12.3456789';
    const payment = Operation.payment({ destination, asset: Asset.native(), amount });
    const { onConfirm } = mount(envelope([payment]));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getAllByText(source).length).toBeGreaterThan(0);
    expect(screen.getByText(destination)).toBeTruthy();
    expect(screen.getByText('12.3456789')).toBeTruthy();
    expect(screen.getByText('0.0000100 XLM (100 stroops)')).toBeTruthy();
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    await screen.findByText('Confirmation completed.');
  });

  it('requires acknowledgement for merge, zero master weight and infinite timeout', () => {
    const merge = Operation.accountMerge({ destination });
    const options = Operation.setOptions({ masterWeight: 0 });
    const operations = [merge, options];
    mount(envelope(operations, true));
    expect(screen.getByText(/Account merge: permanently/)).toBeTruthy();
    expect(screen.getByText(/Master weight 0:/)).toBeTruthy();
    expect(screen.getByText(/Infinite timeout:/)).toBeTruthy();
    const confirm = screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(confirm.disabled).toBe(false);
  });

  it('displays trustline and path payment fields including asset issuer', () => {
    const asset = new Asset('USDC', destination);
    mount(
      envelope([
        Operation.changeTrust({ asset, limit: '100' }),
        Operation.pathPaymentStrictSend({
          sendAsset: Asset.native(),
          sendAmount: '10',
          destination,
          destAsset: asset,
          destMin: '5',
          path: [],
        }),
        Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(),
          sendMax: '20',
          destination,
          destAsset: asset,
          destAmount: '5',
          path: [],
        }),
      ]),
    );
    expect(screen.getByText('changeTrust')).toBeTruthy();
    expect(screen.getByText('pathPaymentStrictSend')).toBeTruthy();
    expect(screen.getByText('pathPaymentStrictReceive')).toBeTruthy();
    expect(screen.getAllByText('USDC (' + destination + ')').length).toBeGreaterThan(0);
  });

  it('shows contract invocation details and requires acknowledgement', () => {
    const contractId = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
    const contract = new Contract(contractId);
    const argument = nativeToScVal(42, { type: 'u32' });
    mount(envelope([contract.call('balance', argument)]));
    expect(screen.getByText('invokeHostFunction')).toBeTruthy();
    expect(screen.getByText('balance')).toBeTruthy();
    expect(screen.getByText(contract.contractId())).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();
    expect(screen.getByText(/Contract invocation: decoded arguments/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveProperty('disabled', true);
  });

  it('rejects malformed XDR and allows Escape dismissal', () => {
    const { onCancel, onConfirm } = mount('not-valid-xdr');
    expect(screen.getByRole('alert').textContent).toMatch(/Invalid or unsupported/);
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveProperty('disabled', true);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('prevents duplicate confirmation while pending and handles failure', async () => {
    let reject!: (reason: Error) => void;
    const callback = vi.fn(() => {
      return new Promise<void>((_resolve, fail) => {
        reject = fail;
      });
    });
    const payment = Operation.payment({ destination, asset: Asset.native(), amount: '1' });
    mount(envelope([payment]), callback);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    const pending = screen.getByRole('button', { name: 'Confirming…' }) as HTMLButtonElement;
    expect(pending.disabled).toBe(true);
    fireEvent.click(pending);
    expect(callback).toHaveBeenCalledTimes(1);
    await act(async () => reject(new Error('failure')));
    expect(screen.getByRole('alert').textContent).toMatch(/Confirmation failed/);
  });

  it('resets risk acknowledgement when the envelope changes', () => {
    const { rerender, props } = mount(envelope([Operation.accountMerge({ destination })]));
    fireEvent.click(screen.getByRole('checkbox'));
    const nextXdr = envelope([Operation.setOptions({ masterWeight: 0 })]);
    rerender(<ConfirmTransactionModal {...props} xdr={nextXdr} />);
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveProperty('disabled', true);
  });

  it('traps focus inside the dialog and restores focus when closed', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    try {
      const payment = Operation.payment({ destination, asset: Asset.native(), amount: '1' });
      const { unmount } = mount(envelope([payment]));
      const dialog = screen.getByRole('dialog');
      const cancel = screen.getByRole('button', { name: 'Cancel' });
      const confirm = screen.getByRole('button', { name: 'Confirm' });
      confirm.focus();
      fireEvent.keyDown(dialog, { key: 'Tab' });
      expect(document.activeElement).toBe(cancel);
      fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(confirm);
      unmount();
      expect(document.activeElement).toBe(trigger);
    } finally {
      trigger.remove();
    }
  });

  it('does not render a closed dialog', () => {
    render(
      <ConfirmTransactionModal
        isOpen={false}
        xdr="invalid"
        network="testnet"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
