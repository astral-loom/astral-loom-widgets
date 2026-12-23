import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { ScValTreeViewer, formatScValSummary } from '../ScValTreeViewer';

const PUBLIC_KEY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

describe('ScValTreeViewer', () => {
  it('renders every ScVal discriminant including i128, u128, i256, u256, bytes, address, error, bool, void', () => {
    const mapVal = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('amount_i128'),
        val: nativeToScVal(-1234567890123456789012345n, { type: 'i128' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('amount_u128'),
        val: nativeToScVal(9876543210987654321098765n, { type: 'u128' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('big_i256'),
        val: nativeToScVal(-(2n ** 140n), { type: 'i256' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('big_u256'),
        val: nativeToScVal(2n ** 140n, { type: 'u256' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('owner'),
        val: Address.fromString(PUBLIC_KEY).toScVal(),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('payload'),
        val: xdr.ScVal.scvBytes(Buffer.from('hello', 'utf8')),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('flag'),
        val: xdr.ScVal.scvBool(true),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('empty'),
        val: xdr.ScVal.scvVoid(),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('err'),
        val: xdr.ScVal.scvError(xdr.ScError.sceContract(42)),
      }),
    ]);

    render(<ScValTreeViewer value={mapVal} defaultExpandDepth={3} />);

    expect(screen.getByRole('tree')).toBeTruthy();
    expect(screen.getByText('-1234567890123456789012345')).toBeTruthy();
    expect(screen.getByText('9876543210987654321098765')).toBeTruthy();
    expect(screen.getByText((-(2n ** 140n)).toString())).toBeTruthy();
    expect(screen.getByText((2n ** 140n).toString())).toBeTruthy();
    expect(screen.getByText(PUBLIC_KEY)).toBeTruthy();
    expect(screen.getByText(/0x68656c6c6f/)).toBeTruthy();
    expect(screen.getByText(/UTF-8: "hello"/)).toBeTruthy();
    expect(screen.getByText('true')).toBeTruthy();
    expect(screen.getByText('ContractError(42)')).toBeTruthy();
  });

  it('accepts base64 XDR string and renders malformed XDR error alert', () => {
    const b64 = xdr.ScVal.scvSymbol('transfer').toXDR('base64');
    const { rerender } = render(<ScValTreeViewer value={b64} />);
    expect(screen.getByText('transfer')).toBeTruthy();
    expect(screen.getByText('symbol')).toBeTruthy();

    rerender(<ScValTreeViewer value="!!!not-valid-xdr!!!" />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(/Invalid ScVal XDR/i)).toBeTruthy();
  });

  it('supports Expand All, Collapse All, and ArrowLeft / ArrowRight keyboard navigation', () => {
    const nestedVec = xdr.ScVal.scvVec([xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('deep_leaf')])]);

    render(<ScValTreeViewer value={nestedVec} defaultExpandDepth={0} />);

    expect(screen.queryByText('deep_leaf')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
    expect(screen.getByText('deep_leaf')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Collapse All' }));
    expect(screen.queryByText('deep_leaf')).toBeNull();

    const rootItem = screen.getAllByRole('treeitem')[0]!;
    fireEvent.keyDown(rootItem, { key: 'ArrowRight' });
    expect(rootItem.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(rootItem, { key: 'ArrowLeft' });
    expect(rootItem.getAttribute('aria-expanded')).toBe('false');
  });

  it('protects against deeply nested payloads with maxDepth cap', () => {
    let deep: xdr.ScVal = xdr.ScVal.scvU32(7);
    for (let i = 0; i < 6; i++) {
      deep = xdr.ScVal.scvVec([deep]);
    }

    render(<ScValTreeViewer value={deep} defaultExpandDepth={10} maxDepth={3} />);
    expect(screen.getByText(/Max nesting depth \(3\) reached/i)).toBeTruthy();
  });

  it('hides type badges when showTypes is false', () => {
    render(<ScValTreeViewer value={xdr.ScVal.scvU32(99)} showTypes={false} />);
    expect(screen.getByText('99')).toBeTruthy();
    expect(screen.queryByText('u32')).toBeNull();
  });

  it('renders u32, i32, u64, i64, timepoint, duration, string, ledgerKey, non-contract error, and binary bytes', () => {
    const mapVal = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('k_u32'), val: xdr.ScVal.scvU32(12) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('k_i32'), val: xdr.ScVal.scvI32(-34) }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_u64'),
        val: xdr.ScVal.scvU64(xdr.Uint64.fromString('56')),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_i64'),
        val: xdr.ScVal.scvI64(xdr.Int64.fromString('-78')),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_tp'),
        val: xdr.ScVal.scvTimepoint(xdr.Uint64.fromString('1700000000')),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_dur'),
        val: xdr.ScVal.scvDuration(xdr.Uint64.fromString('3600')),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_str'),
        val: xdr.ScVal.scvString('stellar'),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_lk_ci'),
        val: xdr.ScVal.scvLedgerKeyContractInstance(),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_lk_nonce'),
        val: xdr.ScVal.scvLedgerKeyNonce(
          new xdr.ScNonceKey({ nonce: xdr.Int64.fromString('999') }),
        ),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_err_ctx'),
        val: xdr.ScVal.scvError(xdr.ScError.sceContext(xdr.ScErrorCode.scecInvalidInput)),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_bin'),
        val: xdr.ScVal.scvBytes(new Uint8Array([0x00, 0xff, 0x01])),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('k_empty_bin'),
        val: xdr.ScVal.scvBytes(new Uint8Array([])),
      }),
    ]);

    render(<ScValTreeViewer value={mapVal} defaultExpandDepth={3} />);

    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('-34')).toBeTruthy();
    expect(screen.getByText('56')).toBeTruthy();
    expect(screen.getByText('-78')).toBeTruthy();
    expect(screen.getByText('1700000000')).toBeTruthy();
    expect(screen.getByText('3600')).toBeTruthy();
    expect(screen.getByText('"stellar"')).toBeTruthy();
    expect(screen.getByText('ContractInstance')).toBeTruthy();
    expect(screen.getByText('999')).toBeTruthy();
    expect(screen.getByText(/sceContext/)).toBeTruthy();
    expect(screen.getByText(/0x00ff01 \(3 B\)/)).toBeTruthy();
    expect(screen.getByText(/0x \(0 B\)/)).toBeTruthy();
  });

  it('renders complex map keys, scvContractInstance, and maxDepth truncation on maps and instances', () => {
    const complexMap = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('composite')]),
        val: xdr.ScVal.scvU32(5),
      }),
    ]);
    const contractInstance = xdr.ScVal.scvContractInstance(
      new xdr.ScContractInstance({
        executable: xdr.ContractExecutable.contractExecutableStellarAsset(),
        storage: [
          new xdr.ScMapEntry({
            key: xdr.ScVal.scvSymbol('admin'),
            val: xdr.ScVal.scvBool(true),
          }),
        ],
      }),
    );

    const { rerender } = render(<ScValTreeViewer value={complexMap} defaultExpandDepth={4} />);
    expect(screen.getByText('Key / Value')).toBeTruthy();
    expect(screen.getByText('composite')).toBeTruthy();

    rerender(<ScValTreeViewer value={contractInstance} defaultExpandDepth={4} />);
    expect(screen.getByText('ContractInstance(1 storage entries)')).toBeTruthy();
    expect(screen.getByText('contractExecutableStellarAsset')).toBeTruthy();

    const deepMap = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('nested'), val: complexMap }),
    ]);
    rerender(<ScValTreeViewer value={deepMap} defaultExpandDepth={5} maxDepth={1} />);
    expect(screen.getByText(/Max nesting depth \(1\) reached/i)).toBeTruthy();

    const deepInstance = xdr.ScVal.scvVec([contractInstance]);
    rerender(<ScValTreeViewer value={deepInstance} defaultExpandDepth={5} maxDepth={1} />);
    expect(screen.getByText(/Max nesting depth \(1\) reached/i)).toBeTruthy();
  });

  it('handles empty XDR string and invalid ScVal object with alerts', () => {
    const { rerender } = render(<ScValTreeViewer value="   " />);
    expect(screen.getByRole('alert').textContent).toContain('ScVal XDR string is empty');

    rerender(<ScValTreeViewer value={null as unknown as xdr.ScVal} />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid ScVal object provided');
  });

  it('supports toggle button clicks and full keyboard navigation (ArrowDown, ArrowUp, ArrowRight, ArrowLeft, Enter, Space)', () => {
    const treeVal = xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol('first'),
      xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('nested_leaf')]),
    ]);

    render(<ScValTreeViewer value={treeVal} defaultExpandDepth={2} />);

    const rootItem = screen.getAllByRole('treeitem')[0]!;
    rootItem.focus();
    fireEvent.keyDown(rootItem, { key: 'ArrowRight' });
    const items = screen.getAllByRole('treeitem');
    expect(document.activeElement).toBe(items[1]);

    fireEvent.keyDown(items[1]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[2]);

    fireEvent.keyDown(items[2]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[1]);

    // ArrowLeft on leaf focuses parent
    fireEvent.keyDown(items[1]!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(rootItem);

    // Enter and Space toggle expandable node
    fireEvent.keyDown(rootItem, { key: 'Enter' });
    expect(rootItem.getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(rootItem, { key: ' ' });
    expect(rootItem.getAttribute('aria-expanded')).toBe('true');

    // Toggle button click
    const toggleBtn = screen.getByRole('button', { name: /Collapse vec/i });
    fireEvent.click(toggleBtn);
    expect(rootItem.getAttribute('aria-expanded')).toBe('false');
  });

  it('formats ScVal summaries for empty/long vecs, empty/long maps, contract instances, and deep nesting', () => {
    expect(formatScValSummary(xdr.ScVal.scvVec([]))).toBe('[]');
    expect(
      formatScValSummary(
        xdr.ScVal.scvVec([
          xdr.ScVal.scvU32(1),
          xdr.ScVal.scvU32(2),
          xdr.ScVal.scvU32(3),
          xdr.ScVal.scvU32(4),
          xdr.ScVal.scvU32(5),
        ]),
      ),
    ).toBe('[1, 2, 3, 4, … +1]');

    expect(formatScValSummary(xdr.ScVal.scvMap([]))).toBe('{}');
    expect(
      formatScValSummary(
        xdr.ScVal.scvMap([
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('a'), val: xdr.ScVal.scvU32(1) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('b'), val: xdr.ScVal.scvU32(2) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('c'), val: xdr.ScVal.scvU32(3) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('d'), val: xdr.ScVal.scvU32(4) }),
        ]),
      ),
    ).toBe('{a: 1, b: 2, c: 3, … +1}');

    const ci = xdr.ScVal.scvContractInstance(
      new xdr.ScContractInstance({
        executable: xdr.ContractExecutable.contractExecutableStellarAsset(),
        storage: [],
      }),
    );
    expect(formatScValSummary(ci)).toBe('ContractInstance');
    expect(formatScValSummary(xdr.ScVal.scvU32(1), 4)).toBe('…');
  });
});
