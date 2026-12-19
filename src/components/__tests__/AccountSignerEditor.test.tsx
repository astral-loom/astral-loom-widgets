import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import {
  AccountSignerEditor,
  type AccountSigner,
  type AccountThresholds,
  type SignerUpdatePlan,
} from '../AccountSignerEditor';

const SIGNER_A = Keypair.random().publicKey();
const SIGNER_B = Keypair.random().publicKey();
const SIGNER_C = Keypair.random().publicKey();

const BASE_THRESHOLDS: AccountThresholds = {
  masterWeight: 1,
  lowThreshold: 1,
  medThreshold: 2,
  highThreshold: 2,
};

const BASE_SIGNERS: AccountSigner[] = [
  { key: SIGNER_A, weight: 1 },
  { key: SIGNER_B, weight: 1 },
];

describe('AccountSignerEditor (#159)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('blocks submit with a lockout alert whenever totalWeight < highThreshold', () => {
    const onSubmit = vi.fn();
    render(
      <AccountSignerEditor
        currentSigners={BASE_SIGNERS}
        currentThresholds={BASE_THRESHOLDS}
        onSubmit={onSubmit}
      />,
    );

    const submitBtn = screen.getByRole('button', {
      name: /Save Signer Changes/i,
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    expect(screen.queryByTestId('lockout-alert')).toBeNull();

    // Raise high threshold above totalWeight (3 -> 4)
    const highInput = screen.getByLabelText('High Threshold');
    fireEvent.change(highInput, { target: { value: '4' } });

    expect(screen.getByTestId('lockout-alert').textContent).toContain('Account Lockout Risk');
    expect(submitBtn.disabled).toBe(true);

    fireEvent.submit(submitBtn.closest('form')!);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('validates signer StrKeys, duplicate signers, and 0..255 / 1..255 bounds inline', () => {
    render(
      <AccountSignerEditor
        currentSigners={BASE_SIGNERS}
        currentThresholds={BASE_THRESHOLDS}
        onSubmit={vi.fn()}
      />,
    );

    const keyInput = screen.getByLabelText('Signer Public Key');
    const weightInput = screen.getByLabelText('Weight');
    const addBtn = screen.getByRole('button', { name: 'Add Signer' });

    // Invalid StrKey
    fireEvent.change(keyInput, { target: { value: 'INVALID_KEY' } });
    fireEvent.click(addBtn);
    expect(screen.getByRole('alert').textContent).toContain('valid 56-character');

    // Duplicate signer
    fireEvent.change(keyInput, { target: { value: SIGNER_A } });
    fireEvent.click(addBtn);
    expect(screen.getByRole('alert').textContent).toContain('already in the list');

    // Weight out of range (0 and 256)
    fireEvent.change(keyInput, { target: { value: SIGNER_C } });
    fireEvent.change(weightInput, { target: { value: '0' } });
    fireEvent.click(addBtn);
    expect(screen.getByRole('alert').textContent).toContain('between 1 and 255');

    fireEvent.change(weightInput, { target: { value: '256' } });
    fireEvent.click(addBtn);
    expect(screen.getByRole('alert').textContent).toContain('between 1 and 255');

    // Threshold out of range (256)
    const lowInput = screen.getByLabelText('Low Threshold');
    fireEvent.change(lowInput, { target: { value: '256' } });
    expect(screen.getByText('Must be an integer 0–255.')).toBeDefined();
    expect(
      (screen.getByRole('button', { name: /Save Signer Changes/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('emits a minimal diff of added, updated, and removed signers and threshold changes on submit', async () => {
    const onSubmit = vi.fn<(diff: SignerUpdatePlan) => Promise<void>>().mockResolvedValue();

    render(
      <AccountSignerEditor
        currentSigners={BASE_SIGNERS}
        currentThresholds={BASE_THRESHOLDS}
        onSubmit={onSubmit}
      />,
    );

    // Update SIGNER_A weight 1 -> 2
    fireEvent.change(screen.getByLabelText(`Weight for ${SIGNER_A}`), { target: { value: '2' } });

    // Remove SIGNER_B
    fireEvent.click(screen.getByRole('button', { name: `Remove signer ${SIGNER_B}` }));

    // Add SIGNER_C with weight 3
    fireEvent.change(screen.getByLabelText('Signer Public Key'), { target: { value: SIGNER_C } });
    fireEvent.change(screen.getByLabelText('Weight'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Signer' }));

    // Adjust high threshold to 3 (totalWeight = 1 + 2 + 3 = 6 >= 3)
    fireEvent.change(screen.getByLabelText('High Threshold'), { target: { value: '3' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Signer Changes/i }));
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      added: [{ key: SIGNER_C, weight: 3 }],
      updated: [{ key: SIGNER_A, weight: 2 }],
      removed: [SIGNER_B],
      thresholds: {
        masterWeight: 1,
        lowThreshold: 1,
        medThreshold: 2,
        highThreshold: 3,
      },
      thresholdsChanged: true,
    });
  });

  it('respects the disabled prop', () => {
    render(
      <AccountSignerEditor
        currentSigners={BASE_SIGNERS}
        currentThresholds={BASE_THRESHOLDS}
        onSubmit={vi.fn()}
        disabled
      />,
    );

    expect((screen.getByLabelText('Master Weight') as HTMLInputElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: /Save Signer Changes/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
