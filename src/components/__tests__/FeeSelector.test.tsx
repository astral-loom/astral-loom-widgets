import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const state = vi.hoisted(() => ({
  horizonUrl: '',
  feeStatsMock: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        httpClient = { interceptors: { request: { use: vi.fn(), eject: vi.fn() } } };
        constructor(url: string) {
          state.horizonUrl = url;
        }
        feeStats() {
          return state.feeStatsMock();
        }
      },
    },
  };
});

import { FeeSelector } from '../FeeSelector';

describe('FeeSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.horizonUrl = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('fetches live Horizon fee_stats and renders Economy/Standard/Priority stroops, XLM, and congestion', async () => {
    state.feeStatsMock.mockResolvedValueOnce({
      last_ledger_base_fee: '100',
      ledger_capacity_usage: '0.84',
      fee_charged: {
        p50: '200',
        p70: '1500',
        p95: '8000',
      },
    });

    const onChange = vi.fn();
    render(<FeeSelector network="testnet" onChange={onChange} />);

    expect(await screen.findByText('200 stroops')).toBeTruthy();
    expect(screen.getByText('0.0000200 XLM')).toBeTruthy();
    expect(screen.getByText('1500 stroops')).toBeTruthy();
    expect(screen.getByText('8000 stroops')).toBeTruthy();
    expect(screen.getByText('Congestion: 84%')).toBeTruthy();
    expect(state.horizonUrl).toBe('https://horizon-testnet.stellar.org');

    fireEvent.click(screen.getByRole('radio', { name: /Priority/i }));
    expect(onChange).toHaveBeenLastCalledWith('8000', 'priority');
  });

  it('falls back cleanly to editable defaults with a warning when Horizon feeStats fails', async () => {
    state.feeStatsMock.mockRejectedValueOnce(new Error('Horizon unavailable'));

    const onChange = vi.fn();
    render(<FeeSelector network="mainnet" onChange={onChange} />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Horizon unavailable');
    expect(screen.getByRole('radio', { name: /Economy/i }).textContent).toContain('100 stroops');
    expect(screen.getByRole('radio', { name: /Standard/i }).textContent).toContain('1000 stroops');
    expect(screen.getByRole('radio', { name: /Priority/i }).textContent).toContain('5000 stroops');

    fireEvent.click(screen.getByRole('radio', { name: /Economy/i }));
    expect(onChange).toHaveBeenLastCalledWith('100', 'economy');
  });

  it('supports accessible radiogroup keyboard navigation and custom stroop validation', async () => {
    const onChange = vi.fn();
    render(
      <FeeSelector
        feeStats={{
          last_ledger_base_fee: '100',
          ledger_capacity_usage: '0.25',
          fee_charged: { p50: '150', p70: '600', p95: '2500' },
        }}
        defaultTier="standard"
        onChange={onChange}
      />,
    );

    const radiogroup = screen.getByRole('radiogroup');
    expect(radiogroup).toBeTruthy();

    const standardRadio = screen.getByRole('radio', { name: /Standard/i });
    expect(standardRadio.getAttribute('aria-checked')).toBe('true');

    // ArrowRight moves to Priority
    fireEvent.keyDown(standardRadio, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('2500', 'priority');

    // ArrowRight moves to Custom
    const priorityRadio = screen.getByRole('radio', { name: /Priority/i });
    fireEvent.keyDown(priorityRadio, { key: 'ArrowRight' });

    const customInput = await screen.findByLabelText(/Custom fee/i);
    fireEvent.change(customInput, { target: { value: '50' } });
    expect(customInput.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('at least 100 stroops');

    fireEvent.change(customInput, { target: { value: '4200' } });
    await waitFor(() => {
      expect(customInput.getAttribute('aria-invalid')).toBe('false');
      expect(onChange).toHaveBeenLastCalledWith('4200', 'custom');
    });

    // Home jumps back to Economy, End jumps to Custom, ArrowLeft moves to Priority
    const customRadio = screen.getByRole('radio', { name: /Custom/i });
    fireEvent.keyDown(customRadio, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('150', 'economy');

    const economyRadio = screen.getByRole('radio', { name: /Economy/i });
    fireEvent.keyDown(economyRadio, { key: 'End' });
    fireEvent.keyDown(customRadio, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('2500', 'priority');

    // Non-numeric custom fee shows whole-number validation error
    fireEvent.click(customRadio);
    const customInput2 = await screen.findByLabelText(/Custom fee/i);
    fireEvent.change(customInput2, { target: { value: 'abc' } });
    expect(screen.getByRole('alert').textContent).toContain('whole number of stroops');
  });
});
