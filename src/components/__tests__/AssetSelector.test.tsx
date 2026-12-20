import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { AssetSelector } from '../AssetSelector';

afterEach(cleanup);
const issuer = Keypair.random().publicKey();
const assets = [{ code: 'XLM', verified: true }, { code: 'USDC', issuer, name: 'USD Coin', balance: '12.5', verified: true }];

describe('AssetSelector', () => {
  it('filters assets and supports keyboard selection', () => {
    const onChange = vi.fn();
    render(<AssetSelector assets={assets} onChange={onChange} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'usd' } });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(assets[1]);
  });
  it('validates a custom issuer before selecting', () => {
    const onChange = vi.fn();
    render(<AssetSelector assets={[]} onChange={onChange} allowCustomAsset />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'USD1' } });
    fireEvent.change(screen.getByLabelText('Custom asset issuer'), { target: { value: issuer } });
    fireEvent.click(screen.getByRole('button', { name: /Add USD1/ }));
    expect(onChange).toHaveBeenCalledWith({ code: 'USD1', issuer, verified: false });
  });
  it('announces an empty result set', () => {
    render(<AssetSelector assets={[]} onChange={vi.fn()} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'missing' } });
    expect(screen.getByRole('status').textContent).toContain('No matching assets');
  });
});
