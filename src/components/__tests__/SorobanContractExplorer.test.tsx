import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SorobanContractExplorer } from '../SorobanContractExplorer';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('SorobanContractExplorer', () => {
  it('rejects an invalid contract ID and falls back to manual entry', async () => {
    render(<SorobanContractExplorer contractId="not-a-contract" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid contract ID');
    expect(screen.getByLabelText('Method name')).toBeTruthy();
  });
  it('renders a supplied spec, filters methods and simulates', async () => {
    const onSimulate = vi.fn().mockResolvedValue({ value: 42n });
    render(
      <SorobanContractExplorer
        spec={{
          hasSpec: true,
          functions: [
            { name: 'transfer', doc: 'Move tokens', inputs: [{ name: 'amount', type: { kind: 'I128' } }], output: [{ kind: 'Bool' }] },
            { name: 'balance', inputs: [{ name: 'id', type: { kind: 'Address' } }], output: [{ kind: 'I128' }] },
          ],
        }}
        onSimulate={onSimulate}
      />,
    );
    fireEvent.change(screen.getByLabelText('Search contract methods'), { target: { value: 'bal' } });
    expect(screen.queryByRole('button', { name: 'transfer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'balance' }));
    fireEvent.change(screen.getByLabelText('id (Address)'), { target: { value: 'GABC' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simulate' }));
    await waitFor(() => expect(onSimulate).toHaveBeenCalledWith('balance', ['GABC']));
    await waitFor(() => expect(screen.getByText(/"value": "42"/)).toBeTruthy());
  });
});
