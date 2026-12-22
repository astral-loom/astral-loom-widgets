import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { AssetSelector } from '../AssetSelector';

afterEach(cleanup);
const issuer = Keypair.random().publicKey();
const assets = [
  { code: 'XLM', verified: true },
  { code: 'USDC', issuer, name: 'USD Coin', balance: '12.5', verified: true },
];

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
  it('shows labels, balances and verified markers and selects with the mouse', () => {
    const onChange = vi.fn();
    render(<AssetSelector assets={assets} value={assets[0]} onChange={onChange} label="Token" />);
    expect(screen.getByLabelText('Token')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '' } });
    fireEvent.focus(screen.getByRole('combobox'));
    expect(screen.getByText('USD Coin')).toBeTruthy();
    expect(screen.getByText('12.5')).toBeTruthy();
    expect(screen.getAllByText('Verified').length).toBeGreaterThan(0);
    fireEvent.mouseEnter(screen.getByText('USD Coin'));
    fireEvent.mouseDown(screen.getByText('USD Coin'));
    fireEvent.click(screen.getByText('USD Coin'));
    expect(onChange).toHaveBeenCalledWith(assets[1]);
  });
  it('handles arrow up, escape and custom asset validation errors', () => {
    const onChange = vi.fn();
    render(<AssetSelector assets={assets} onChange={onChange} allowCustomAsset />);
    const input = screen.getByRole('combobox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'bad code!' } });
    fireEvent.click(screen.getByRole('button', { name: /Add bad code!/ }));
    expect(screen.getByRole('alert').textContent).toContain('1–12 letters');
    fireEvent.change(input, { target: { value: 'USD1' } });
    fireEvent.change(screen.getByLabelText('Custom asset issuer'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: /Add USD1/ }));
    expect(screen.getByRole('alert').textContent).toContain('valid Stellar issuer');
  });
  it('respects the disabled prop', () => {
    render(<AssetSelector assets={assets} onChange={vi.fn()} disabled />);
    expect((screen.getByRole('combobox') as HTMLInputElement).disabled).toBe(true);
  });
});
