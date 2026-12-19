import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SorobanResourceEstimator } from '../SorobanResourceEstimator';

describe('SorobanResourceEstimator', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders CPU, read/write bytes, footprint keys, and fee breakdown from structured metrics', () => {
    render(
      <SorobanResourceEstimator
        metrics={{
          minResourceFee: '125000',
          baseFee: '100',
          instructions: 45_000_000,
          readBytes: 50_000,
          writeBytes: 10_000,
          readKeysCount: 10,
          writeKeysCount: 4,
        }}
      />,
    );

    expect(screen.getByText('Within limits')).toBeTruthy();

    const cpuBar = screen.getByRole('progressbar', { name: 'CPU Instructions' });
    expect(cpuBar.getAttribute('aria-valuenow')).toBe('45000000');
    expect(cpuBar.getAttribute('aria-valuemax')).toBe('100000000');
    expect(cpuBar.getAttribute('aria-valuetext')).toContain('45%');

    const readKeysBar = screen.getByRole('progressbar', { name: 'Footprint Read Keys' });
    expect(readKeysBar.getAttribute('aria-valuenow')).toBe('10');

    expect(screen.getByText(/125,000 stroops \(0\.0125000 XLM\)/)).toBeTruthy();
    expect(screen.getByText(/125,100 stroops \(0\.0125100 XLM\)/)).toBeTruthy();
  });

  it('highlights and labels >80% utilization accessibly (not color alone)', () => {
    render(
      <SorobanResourceEstimator
        metrics={{
          minResourceFee: 500_000,
          instructions: 92_000_000,
          readBytes: 180_000,
          writeBytes: 60_000,
          readKeysCount: 36,
          writeKeysCount: 22,
        }}
      />,
    );

    expect(screen.getByText('High utilization')).toBeTruthy();
    const cpuBar = screen.getByRole('progressbar', { name: 'CPU Instructions' });
    expect(cpuBar.getAttribute('aria-valuetext')).toContain('High utilization');
    expect(cpuBar.querySelector('.loom-resource-fill--danger')).toBeTruthy();
  });

  it('extracts metrics from a Soroban simulation response and handles missing fields gracefully', () => {
    const mockSimulation = {
      minResourceFee: '300000',
      transactionData: {
        build: () => ({
          resources: () => ({
            instructions: () => 25_000_000,
            diskReadBytes: () => 16_384,
            writeBytes: () => 4_096,
            footprint: () => ({
              readOnly: () => ['k1', 'k2', 'k3'],
              readWrite: () => ['k4', 'k5'],
            }),
          }),
        }),
      },
    };

    render(
      <SorobanResourceEstimator
        simulation={
          mockSimulation as unknown as Parameters<typeof SorobanResourceEstimator>[0]['simulation']
        }
      />,
    );

    expect(
      screen.getByRole('progressbar', { name: 'CPU Instructions' }).getAttribute('aria-valuenow'),
    ).toBe('25000000');
    expect(
      screen
        .getByRole('progressbar', { name: 'Footprint Read Keys' })
        .getAttribute('aria-valuenow'),
    ).toBe('5');
    expect(
      screen
        .getByRole('progressbar', { name: 'Footprint Write Keys' })
        .getAttribute('aria-valuenow'),
    ).toBe('2');

    // Legacy simulation cost shape + sub-1KB byte formatting
    cleanup();
    render(
      <SorobanResourceEstimator
        simulation={
          {
            minResourceFee: '1000',
            cost: { cpuInsns: '500000', memBytes: '512' },
          } as unknown as Parameters<typeof SorobanResourceEstimator>[0]['simulation']
        }
      />,
    );
    expect(screen.getByText(/512 B/)).toBeTruthy();

    // Missing optional cost fields render N/A without crashing
    cleanup();
    render(<SorobanResourceEstimator metrics={{ minResourceFee: 0 }} />);
    expect(screen.getAllByText('N/A').length).toBe(5);

    // Null simulation renders empty state
    cleanup();
    render(<SorobanResourceEstimator simulation={null} />);
    expect(screen.getByText(/No simulation data available/i)).toBeTruthy();
  });
});
