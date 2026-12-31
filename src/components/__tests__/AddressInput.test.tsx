import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Keypair, StrKey } from '@stellar/stellar-sdk';
import { AddressInput } from '../AddressInput';

const ACCOUNT = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 21)).publicKey();
const OTHER_ACCOUNT = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 22)).publicKey();
const CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 23));
const MUXED = 'MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFJJAM';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('AddressInput', () => {
  it('validates account, contract, and muxed StrKeys and previews valid addresses', () => {
    const { rerender } = render(<AddressInput value={ACCOUNT} />);
    expect(screen.getByLabelText('Stellar address').getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByLabelText('Valid address preview')).toBeTruthy();

    rerender(<AddressInput value={CONTRACT} />);
    expect(screen.getByLabelText('Stellar address').getAttribute('aria-invalid')).toBeNull();

    rerender(<AddressInput value={MUXED} />);
    expect(screen.getByLabelText('Stellar address').getAttribute('aria-invalid')).toBeNull();
  });

  it('reports checksum errors and enforces allowed address types accessibly', () => {
    const { rerender } = render(<AddressInput value={`${ACCOUNT.slice(0, -1)}A`} />);
    const input = screen.getByLabelText('Stellar address');
    const error = screen.getByRole('alert');
    expect(error.textContent).toContain('StrKey checksum');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(error.id);

    rerender(<AddressInput value={CONTRACT} allowedTypes={['account']} />);
    expect(screen.getByRole('alert').textContent).toContain('not allowed');
    expect(screen.getByLabelText('Stellar address').getAttribute('aria-invalid')).toBe('true');
  });

  it('trims whitespace on change and reports the normalized value', () => {
    const onChange = vi.fn();
    render(<AddressInput onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Stellar address'), {
      target: { value: `  ${ACCOUNT} \n` },
    });
    expect(onChange).toHaveBeenCalledWith(ACCOUNT);
    expect((screen.getByLabelText('Stellar address') as HTMLInputElement).value).toBe(ACCOUNT);
    expect(screen.getByLabelText('Valid address preview')).toBeTruthy();
  });

  it('debounces federation lookup and validates its resolved account', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn();
    const resolver = vi.fn().mockResolvedValue({ accountId: ACCOUNT, memo: '42', memoType: 'id' });
    render(
      <AddressInput
        value="alice*example.com"
        resolveFederation={resolver}
        onResolved={onResolved}
      />,
    );

    expect(resolver).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(resolver).toHaveBeenCalledWith('alice*example.com');
    expect(onResolved).toHaveBeenCalledWith({ accountId: ACCOUNT, memo: '42', memoType: 'id' });
    expect(screen.getByLabelText('Valid address preview')).toBeTruthy();
  });

  it('ignores a late federation response after the value changes', async () => {
    vi.useFakeTimers();
    let resolveFirst!: (result: { accountId: string }) => void;
    const resolver = vi.fn((address: string) => {
      if (address.startsWith('alice')) {
        return new Promise<{ accountId: string }>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve({ accountId: OTHER_ACCOUNT });
    });
    const onResolved = vi.fn();
    const { rerender } = render(
      <AddressInput
        value="alice*example.com"
        resolveFederation={resolver}
        onResolved={onResolved}
      />,
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(screen.getByRole('status')).toBeTruthy();

    rerender(
      <AddressInput value="bob*example.com" resolveFederation={resolver} onResolved={onResolved} />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(screen.getByLabelText('Valid address preview')).toBeTruthy();

    await act(async () => {
      resolveFirst({ accountId: ACCOUNT });
    });
    expect(onResolved).toHaveBeenCalledTimes(1);
    expect(onResolved).toHaveBeenCalledWith({ accountId: OTHER_ACCOUNT });
  });

  it('shows federation lookup errors with accessible feedback', async () => {
    vi.useFakeTimers();
    const resolver = vi.fn().mockRejectedValue(new Error('Account not found'));
    render(<AddressInput value="alice*example.com" resolveFederation={resolver} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    const error = screen.getByRole('alert');
    expect(error.textContent).toBe('Account not found');
    expect(screen.getByLabelText('Stellar address').getAttribute('aria-describedby')).toBe(
      error.id,
    );
  });

  it('does not start a federation lookup when disabled', async () => {
    vi.useFakeTimers();
    const resolver = vi.fn();
    render(<AddressInput value="alice*example.com" resolveFederation={resolver} disabled />);
    expect((screen.getByLabelText('Stellar address') as HTMLInputElement).disabled).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(resolver).not.toHaveBeenCalled();
  });
});
