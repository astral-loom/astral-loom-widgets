import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  StellarErrorAlert,
  explainStellarError,
  extractResultCodes,
  safeStringify,
} from '../StellarErrorAlert';

afterEach(() => {
  cleanup();
});

describe('explainStellarError — Horizon classic result codes', () => {
  it('maps a nested Horizon result_codes payload with op_underfunded to friendly copy', () => {
    const horizonError = {
      response: {
        status: 400,
        data: {
          type: 'https://stellar.org/horizon-errors/transaction_failed',
          title: 'Transaction Failed',
          detail: 'The transaction failed when submitted to the stellar network.',
          extras: {
            result_codes: { transaction: 'tx_failed', operations: ['op_underfunded'] },
          },
        },
      },
    };

    const result = explainStellarError(horizonError);
    expect(result.category).toBe('classic');
    expect(result.title).toBe('Insufficient funds');
    expect(result.code).toBe('op_underfunded');
    expect(result.message).toMatch(/does not hold enough of this asset/i);
    expect(result.hint).toBeTruthy();
  });

  it('prefers the operation code over the generic tx_failed code', () => {
    const result = explainStellarError({
      response: {
        data: {
          extras: { result_codes: { transaction: 'tx_failed', operations: ['op_no_trust'] } },
        },
      },
    });
    expect(result.code).toBe('op_no_trust');
    expect(result.title).toBe('Recipient cannot receive this asset');
  });

  it('maps a flat result_codes payload and transaction-only codes', () => {
    expect(explainStellarError({ result_codes: { transaction: 'tx_bad_seq' } }).title).toBe(
      'Transaction sequence is out of date',
    );
    expect(
      explainStellarError({ extras: { result_codes: { transaction: 'tx_insufficient_fee' } } })
        .code,
    ).toBe('tx_insufficient_fee');
  });

  it('falls back to a readable message for unmapped result codes', () => {
    const result = explainStellarError({
      response: { data: { extras: { result_codes: { operations: ['op_weird_unknown'] } } } },
    });
    expect(result.category).toBe('classic');
    expect(result.title).toBe('Operation rejected');
    expect(result.code).toBe('op_weird_unknown');
  });

  it('extracts result codes from each supported shape', () => {
    expect(extractResultCodes({ result_codes: { transaction: 'tx_failed' } })).toEqual({
      transaction: 'tx_failed',
      operations: [],
    });
    expect(
      extractResultCodes({
        response: { data: { extras: { result_codes: { operations: ['op_no_trust'] } } } },
      }),
    ).toEqual({ transaction: undefined, operations: ['op_no_trust'] });
    expect(extractResultCodes({ message: 'nope' })).toBeUndefined();
  });
});

describe('explainStellarError — Soroban', () => {
  it('detects a contract host error and keeps the contract error number', () => {
    const result = explainStellarError(
      new Error('HostError: Error(Contract, #5)\n\nEvent log (newest first):'),
    );
    expect(result.category).toBe('soroban');
    expect(result.title).toBe('Contract call failed');
    expect(result.code).toBe('HOST_ERROR_CONTRACT_5');
    expect(result.technical).toContain('Error(Contract, #5)');
  });

  it('explains archived ledger entries as a restore requirement', () => {
    const result = explainStellarError(
      new Error('HostError: Error(Storage, MissingValue): ledger entry is archived'),
    );
    expect(result.category).toBe('soroban');
    expect(result.title).toBe('Contract data needs restoring');
    expect(result.hint).toMatch(/RestoreFootprint/);
  });

  it('explains budget exhaustion', () => {
    const result = explainStellarError({ message: 'HostError: Error(Budget, ExceededLimit)' });
    expect(result.category).toBe('soroban');
    expect(result.code).toBe('SOROBAN_BUDGET_EXCEEDED');
  });

  it('explains missing authorization', () => {
    const result = explainStellarError(
      'HostError: Error(Auth, InvalidAction): unauthorized to invoke',
    );
    expect(result.category).toBe('soroban');
    expect(result.code).toBe('SOROBAN_AUTH_ERROR');
  });
});

describe('explainStellarError — wallets, StellarKitError shapes, and transport errors', () => {
  it('maps a user-declined wallet request', () => {
    const result = explainStellarError(new Error('User declined access to the wallet'));
    expect(result.category).toBe('wallet');
    expect(result.title).toBe('Wallet request was not approved');
    expect(result.code).toBe('WALLET_REQUEST_REJECTED');
  });

  it('maps a missing wallet extension', () => {
    expect(explainStellarError('WalletNotFound: no wallet detected').category).toBe('wallet');
  });

  it('handles StellarKitError-shaped { code, message } objects', () => {
    const result = explainStellarError({
      code: 'ACCOUNT_NOT_FOUND',
      message: 'Account GAAAA...WHF was not found on this network.',
    });
    expect(result.category).toBe('classic');
    expect(result.title).toBe('Account not found');
    expect(result.message).toMatch(/was not found/);
  });

  it('classifies coded errors into network and soroban buckets', () => {
    expect(explainStellarError({ code: 'RPC_TIMEOUT', message: 'rpc timed out' }).category).toBe(
      'network',
    );
    expect(explainStellarError({ code: 'SIMULATION_FAILED', message: 'x' }).category).toBe(
      'soroban',
    );
    expect(explainStellarError({ code: 'WEIRD_CODE', message: 'x' }).title).toBe('Weird code');
  });

  it('maps transport failures to a network explanation', () => {
    const result = explainStellarError(new TypeError('Failed to fetch'));
    expect(result.category).toBe('network');
    expect(result.title).toBe('Cannot reach the Stellar network');
  });

  it('falls back to the plain message for unclassified errors', () => {
    expect(explainStellarError(new Error('Something odd happened')).message).toBe(
      'Something odd happened',
    );
  });
});

describe('StellarErrorAlert — robustness', () => {
  it('renders without crashing for null, undefined, strings, and numbers', () => {
    for (const value of [null, undefined, 'raw string failure', 42, true]) {
      const { unmount } = render(<StellarErrorAlert error={value} />);
      expect(screen.getByRole('alert')).toBeTruthy();
      unmount();
    }
  });

  it('renders without crashing for circular error objects', () => {
    const circular: Record<string, unknown> = { message: 'circular payload', code: 'TX_FAILED' };
    circular.self = circular;
    const { container } = render(<StellarErrorAlert error={circular} showTechnicalDetails />);
    expect(container.textContent).toContain('[Circular]');
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('does not throw when a property getter throws', () => {
    const hostile = {
      get message(): string {
        throw new Error('getter exploded');
      },
    };
    expect(() => render(<StellarErrorAlert error={hostile} />)).not.toThrow();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('survives BigInt and nested values in the technical payload', () => {
    const result = explainStellarError({ message: 'big', amount: BigInt(10), nested: { a: 1 } });
    expect(result.technical).toContain('"10"');
    expect(safeStringify(BigInt(5))).toContain('5');
  });
});

describe('StellarErrorAlert — rendering and interaction', () => {
  const horizonError = {
    response: {
      data: { extras: { result_codes: { transaction: 'tx_failed', operations: ['op_no_trust'] } } },
    },
  };

  it('renders friendly copy, the code, and the category attribute', () => {
    const { container } = render(<StellarErrorAlert error={horizonError} />);
    const root = container.querySelector('.loom-error-alert');
    expect(root?.getAttribute('data-loom-error-category')).toBe('classic');
    expect(root?.getAttribute('data-loom-error-code')).toBe('op_no_trust');
    expect(screen.getByText('Recipient cannot receive this asset')).toBeTruthy();
  });

  it('keeps technical details collapsed by default and toggles them', () => {
    render(<StellarErrorAlert error={horizonError} />);
    const toggle = screen.getByRole('button', { name: 'Technical details' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('.loom-error-details')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const details = document.querySelector('.loom-error-details');
    expect(details?.textContent).toContain('result_codes');

    fireEvent.click(toggle);
    expect(document.querySelector('.loom-error-details')).toBeNull();
  });

  it('starts expanded when showTechnicalDetails is true', () => {
    render(<StellarErrorAlert error="boom" showTechnicalDetails />);
    expect(document.querySelector('.loom-error-details')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Hide technical details' })).toBeTruthy();
  });

  it('fires onRetry and onDismiss from keyboard-activatable buttons', () => {
    const onRetry = vi.fn();
    const onDismiss = vi.fn();
    render(<StellarErrorAlert error="boom" onRetry={onRetry} onDismiss={onDismiss} />);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('omits action buttons that have no handlers', () => {
    render(<StellarErrorAlert error="boom" />);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('merges a custom className', () => {
    const { container } = render(<StellarErrorAlert error="boom" className="my-alert" />);
    expect(container.querySelector('.loom-error-alert.my-alert')).not.toBeNull();
  });
});
