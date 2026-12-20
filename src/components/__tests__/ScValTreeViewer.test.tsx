import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { ScValTreeViewer } from '../ScValTreeViewer';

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
});
