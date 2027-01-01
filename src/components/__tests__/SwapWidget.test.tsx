import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SwapWidget } from '../SwapWidget';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function mockFetchOnce(records: unknown[]) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ _embedded: { records } }) }));
}

describe('SwapWidget', () => {
  it('debounces and renders route, rate and min received', async () => {
    mockFetchOnce([{ source_amount: '10', destination_amount: '2.5', path: [{ asset_type: 'credit_alphanum4', asset_code: 'USDC', asset_issuer: 'GISSUER' }] }]);
    render(<SwapWidget debounceMs={10} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '10' } });
    await waitFor(() => expect(screen.getByText(/Route:/)).toBeTruthy());
    expect(screen.getByText(/2\.5/)).toBeTruthy();
    expect(screen.getByText(/Minimum received/)).toBeTruthy();
  });
  it('shows an error when no liquidity path exists', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ _embedded: { records: [] } }) }));
    render(<SwapWidget debounceMs={10} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '5' } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('No liquidity'));
  });
  it('invokes onSwap with the expected payload', async () => {
    mockFetchOnce([{ source_amount: '10', destination_amount: '2.5', path: [] }]);
    const onSwap = vi.fn();
    render(<SwapWidget debounceMs={10} onSwap={onSwap} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '10' } });
    await waitFor(() => expect(screen.getByText(/Rate:/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Swap' }));
    expect(onSwap).toHaveBeenCalledWith(expect.objectContaining({ mode: 'send', slippageBps: 10, destAmount: '2.5' }));
  });
  it('flips assets and clears the amount', () => {
    render(<SwapWidget />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '3' } });
    fireEvent.click(screen.getByLabelText('Flip send and receive assets'));
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('');
  });
});
