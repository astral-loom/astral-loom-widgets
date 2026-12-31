import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SorobanRestoreBanner, formatStroopsToXlm } from '../SorobanRestoreBanner';

describe('formatStroopsToXlm', () => {
  it('converts stroops to fixed-point XLM using BigInt precision', () => {
    expect(formatStroopsToXlm('0')).toBe('0.0000000');
    expect(formatStroopsToXlm('1')).toBe('0.0000001');
    expect(formatStroopsToXlm('10000000')).toBe('1.0000000');
    expect(formatStroopsToXlm('123456789')).toBe('12.3456789');
    // Beyond Number.MAX_SAFE_INTEGER (9007199254740991)
    expect(formatStroopsToXlm('90071992547409999999')).toBe('9007199254740.9999999');
  });

  it('handles negative and invalid stroop inputs safely', () => {
    expect(formatStroopsToXlm('-5000000')).toBe('-0.5000000');
    expect(formatStroopsToXlm('not-a-number')).toBe('0.0000000');
    expect(formatStroopsToXlm('')).toBe('0.0000000');
  });
});

describe('SorobanRestoreBanner', () => {
  it('renders alert role, explanation, stroops and XLM fee, and archived key count', () => {
    render(
      <SorobanRestoreBanner
        minResourceFee="2500000"
        archivedKeysCount={3}
        className="custom-banner"
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('loom-restore-banner');
    expect(alert.className).toContain('custom-banner');
    expect(screen.getByText('Archived Soroban State Detected')).toBeTruthy();
    expect(screen.getByText('3 archived ledger entries')).toBeTruthy();
    expect(screen.getByText('0.2500000 XLM')).toBeTruthy();
    expect(screen.getByText('(2500000 stroops)')).toBeTruthy();
  });

  it('renders singular label for 1 archived entry', () => {
    render(<SorobanRestoreBanner minResourceFee="100" archivedKeysCount={1} />);
    expect(screen.getByText('1 archived ledger entry')).toBeTruthy();
  });

  it('disables the Restore button while restoring is true', () => {
    const onRestore = vi.fn().mockResolvedValue(undefined);
    render(<SorobanRestoreBanner minResourceFee="500000" onRestore={onRestore} restoring={true} />);

    const button = screen.getByRole('button', { name: /Restoring state/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(onRestore).not.toHaveBeenCalled();
  });

  it('invokes onRestore and shows loading state until promise resolves', async () => {
    let resolveRestore!: () => void;
    const onRestore = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        }),
    );

    render(<SorobanRestoreBanner minResourceFee="100000" onRestore={onRestore} />);

    const button = screen.getByRole('button', { name: /Restore Archived State/i });
    fireEvent.click(button);

    expect(onRestore).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByRole('button', { name: /Restoring state/i }) as HTMLButtonElement).disabled,
    ).toBe(true);

    resolveRestore();
    await waitFor(() => {
      expect(
        (screen.getByRole('button', { name: /Restore Archived State/i }) as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
  });

  it('surfaces external error prop and rejected onRestore errors cleanly', async () => {
    const { rerender } = render(
      <SorobanRestoreBanner
        minResourceFee="100000"
        error="Insufficient XLM balance for restoration"
      />,
    );

    expect(screen.getByText('Insufficient XLM balance for restoration')).toBeTruthy();

    const failingRestore = vi.fn().mockRejectedValue(new Error('Wallet rejected signature'));
    rerender(
      <SorobanRestoreBanner minResourceFee="100000" onRestore={failingRestore} error={null} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Restore Archived State/i }));
    await waitFor(() => {
      expect(screen.getByText('Wallet rejected signature')).toBeTruthy();
    });
  });
});
