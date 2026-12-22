import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ContractMethodSelector, ContractMethod } from '../ContractMethodSelector';

const methods: ContractMethod[] = [
  {
    name: 'transfer',
    inputs: [
      { name: 'to', type: 'Address' },
      { name: 'amount', type: 'i128' },
    ],
    outputs: [],
    doc: 'Move tokens to another address.',
  },
  {
    name: 'balance',
    inputs: [{ name: 'id', type: 'Address' }],
    outputs: ['i128'],
    doc: 'Read the current balance.',
  },
];

describe('ContractMethodSelector', () => {
  it('filters methods and shows parameter and documentation details', () => {
    render(<ContractMethodSelector methods={methods} onSelect={vi.fn()} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'bal' } });
    expect(screen.getByRole('option', { name: /balance/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /transfer/ })).toBeNull();
    expect(screen.getByText('id: Address')).toBeTruthy();
    expect(screen.getByText('Read the current balance.')).toBeTruthy();
  });

  it('supports ArrowUp/ArrowDown and Enter to select the active method', () => {
    const onSelect = vi.fn();
    render(<ContractMethodSelector methods={methods} onSelect={onSelect} />);
    const search = screen.getByRole('combobox');
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: /transfer/ }).getAttribute('aria-selected')).toBe(
      'true',
    );
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith('transfer');
  });

  it('shows a clear empty state when no method matches', () => {
    render(<ContractMethodSelector methods={methods} onSelect={vi.fn()} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'unknown' } });
    expect(screen.getByText('No methods match your search.')).toBeTruthy();
  });
});
