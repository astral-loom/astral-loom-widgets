import React, { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';
import { ScValArgBuilder, type ScValArgRow } from '../ScValArgBuilder';

const account = Keypair.random().publicKey();
const contract = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4';

type OnChange = (scVals: xdr.ScVal[], serializedArgs: string[]) => void;

function lastCall(onChange: ReturnType<typeof vi.fn<OnChange>>) {
  const call = onChange.mock.calls[onChange.mock.calls.length - 1];
  if (!call) throw new Error('onChange was not called');
  return call;
}

describe('ScValArgBuilder', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('emits empty args on mount when there are no rows', () => {
    const onChange = vi.fn<OnChange>();
    render(<ScValArgBuilder onChange={onChange} className="extra" />);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([], []);
    expect(screen.getByText(/No arguments yet/)).toBeTruthy();
    expect(document.querySelector('.loom-scval-builder.extra')).toBeTruthy();
  });

  it('builds valid ScVals and serialized args for every type', () => {
    const onChange = vi.fn<OnChange>();
    const initialArgs: ScValArgRow[] = [
      { type: 'address', value: account },
      { type: 'symbol', value: 'transfer' },
      { type: 'string', value: 'hello world' },
      { type: 'bool', value: 'true' },
      { type: 'u32', value: '42' },
      { type: 'i32', value: '-42' },
      { type: 'u64', value: '18446744073709551615' },
      { type: 'i64', value: '-9223372036854775808' },
      { type: 'u128', value: '340282366920938463463374607431768211455' },
      { type: 'i128', value: '1000' },
      { type: 'bytes', value: '0xDEADbeef' },
      { type: 'vec', value: 'u32:1, symbol:foo' },
      { type: 'void', value: '' },
    ];
    render(<ScValArgBuilder onChange={onChange} initialArgs={initialArgs} />);

    expect(onChange).toHaveBeenCalledTimes(1);
    const [scVals, serialized] = lastCall(onChange);
    expect(serialized).toEqual([
      `address:${account}`,
      'symbol:transfer',
      'string:hello world',
      'bool:true',
      'u32:42',
      'i32:-42',
      'u64:18446744073709551615',
      'i64:-9223372036854775808',
      'u128:340282366920938463463374607431768211455',
      'i128:1000',
      'bytes:deadbeef',
      'vec:u32:1,symbol:foo',
      'void:',
    ]);
    expect(scVals).toHaveLength(13);
    expect(scVals.every((v) => v instanceof xdr.ScVal)).toBe(true);
    const natives = scVals.map((v) => scValToNative(v));
    expect(natives[0]).toBe(account);
    expect(natives[1]).toBe('transfer');
    expect(natives[2]).toBe('hello world');
    expect(natives[3]).toBe(true);
    expect(natives[4]).toBe(42);
    expect(natives[5]).toBe(-42);
    expect(natives[6]).toBe(18446744073709551615n);
    expect(natives[7]).toBe(-9223372036854775808n);
    expect(natives[8]).toBe(340282366920938463463374607431768211455n);
    expect(natives[9]).toBe(1000n);
    expect(Array.from(natives[10] as Uint8Array)).toEqual([0xde, 0xad, 0xbe, 0xef]);
    expect(natives[11]).toEqual([1, 'foo']);
    expect(natives[12]).toBeNull();
    // The vec ScVal matches a hand-built one byte for byte.
    expect(scVals[11]?.toXDR('base64')).toBe(
      xdr.ScVal.scvVec([
        nativeToScVal(1, { type: 'u32' }),
        nativeToScVal('foo', { type: 'symbol' }),
      ]).toXDR('base64'),
    );
  });

  it('accepts a C... contract address and rejects a bad StrKey inline', () => {
    const onChange = vi.fn<OnChange>();
    render(
      <ScValArgBuilder onChange={onChange} initialArgs={[{ type: 'address', value: contract }]} />,
    );
    expect(lastCall(onChange)[1]).toEqual([`address:${contract}`]);

    const callsBefore = onChange.mock.calls.length;
    const input = screen.getByLabelText('Argument 1 value');
    fireEvent.change(input, { target: { value: 'GNOTAREALKEY' } });
    expect(screen.getByRole('alert').textContent).toMatch(/valid G\.\.\. account or C\.\.\./);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(onChange.mock.calls.length).toBe(callsBefore);

    fireEvent.change(input, { target: { value: account } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(lastCall(onChange)[1]).toEqual([`address:${account}`]);
  });

  it('adds, edits, reorders (buttons and Alt+Arrow keys), and removes rows', () => {
    const onChange = vi.fn<OnChange>();
    render(
      <ScValArgBuilder
        onChange={onChange}
        initialArgs={[
          { type: 'symbol', value: 'first' },
          { type: 'u32', value: '2' },
        ]}
      />,
    );
    expect(lastCall(onChange)[1]).toEqual(['symbol:first', 'u32:2']);

    // Add a row: it starts as an empty (invalid) symbol, so nothing emits
    // until it is filled in.
    fireEvent.click(screen.getByRole('button', { name: 'Add argument' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Symbols are 1-32/);
    const callsBefore = onChange.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Argument 3 value'), {
      target: { value: 'third' },
    });
    expect(onChange.mock.calls.length).toBe(callsBefore + 1);
    expect(lastCall(onChange)[1]).toEqual(['symbol:first', 'u32:2', 'symbol:third']);

    // Move buttons, with ends disabled.
    expect(
      (screen.getByRole('button', { name: 'Move argument 1 up' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Move argument 3 down' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Move argument 1 down' }));
    expect(lastCall(onChange)[1]).toEqual(['u32:2', 'symbol:first', 'symbol:third']);

    // Alt+ArrowDown / Alt+ArrowUp from inside a row.
    fireEvent.keyDown(screen.getByLabelText('Argument 1 value'), {
      key: 'ArrowDown',
      altKey: true,
    });
    expect(lastCall(onChange)[1]).toEqual(['symbol:first', 'u32:2', 'symbol:third']);
    fireEvent.keyDown(screen.getByLabelText('Argument 3 value'), {
      key: 'ArrowUp',
      altKey: true,
    });
    expect(lastCall(onChange)[1]).toEqual(['symbol:first', 'symbol:third', 'u32:2']);
    // A plain ArrowDown does not reorder.
    const callsAfterKeys = onChange.mock.calls.length;
    fireEvent.keyDown(screen.getByLabelText('Argument 1 value'), { key: 'ArrowDown' });
    expect(onChange.mock.calls.length).toBe(callsAfterKeys);

    // Accessible removal.
    fireEvent.click(screen.getByRole('button', { name: 'Remove argument 2' }));
    expect(lastCall(onChange)[1]).toEqual(['symbol:first', 'u32:2']);
    expect(screen.queryByLabelText('Argument 3 value')).toBeNull();
  });

  it('validates integer bounds per type and normalizes the serialized value', () => {
    const invalid: ScValArgRow[] = [
      { type: 'u32', value: '4294967296' },
      { type: 'u32', value: '-1' },
      { type: 'i32', value: '2147483648' },
      { type: 'i32', value: '-2147483649' },
      { type: 'u64', value: '18446744073709551616' },
      { type: 'i64', value: '9223372036854775808' },
      { type: 'u128', value: '340282366920938463463374607431768211456' },
      { type: 'i128', value: '-170141183460469231731687303715884105729' },
      { type: 'i128', value: '1.5' },
      { type: 'u64', value: 'abc' },
      { type: 'u32', value: '' },
    ];
    for (const row of invalid) {
      const onChange = vi.fn<OnChange>();
      render(<ScValArgBuilder onChange={onChange} initialArgs={[row]} />);
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('alert').textContent).toMatch(/integer between/);
      cleanup();
    }

    const onChange = vi.fn<OnChange>();
    render(
      <ScValArgBuilder onChange={onChange} initialArgs={[{ type: 'i128', value: ' 0001000 ' }]} />,
    );
    expect(lastCall(onChange)[1]).toEqual(['i128:1000']);
  });

  it('validates symbols and hex bytes inline', () => {
    const invalid: Array<[ScValArgRow, RegExp]> = [
      [{ type: 'symbol', value: 'has-dash' }, /Symbols are 1-32/],
      [{ type: 'symbol', value: 'a'.repeat(33) }, /Symbols are 1-32/],
      [{ type: 'symbol', value: '' }, /Symbols are 1-32/],
      [{ type: 'bytes', value: 'abc' }, /even-length hexadecimal/],
      [{ type: 'bytes', value: 'zz' }, /even-length hexadecimal/],
      [{ type: 'bytes', value: '0x123' }, /even-length hexadecimal/],
    ];
    for (const [row, message] of invalid) {
      const onChange = vi.fn<OnChange>();
      render(<ScValArgBuilder onChange={onChange} initialArgs={[row]} />);
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('alert').textContent).toMatch(message);
      cleanup();
    }

    // Empty bytes is a valid empty byte array; 0x is stripped and lowercased.
    const onChange = vi.fn<OnChange>();
    render(
      <ScValArgBuilder
        onChange={onChange}
        initialArgs={[
          { type: 'bytes', value: '' },
          { type: 'bytes', value: '0XAB' },
        ]}
      />,
    );
    expect(lastCall(onChange)[1]).toEqual(['bytes:', 'bytes:ab']);
  });

  it('parses vec entries recursively and reports per-item errors', () => {
    const onChange = vi.fn<OnChange>();
    render(
      <ScValArgBuilder
        onChange={onChange}
        initialArgs={[
          { type: 'vec', value: `address:${contract}, bool:false, bytes:00ff, void:` },
          { type: 'vec', value: '' },
        ]}
      />,
    );
    const [scVals, serialized] = lastCall(onChange);
    expect(serialized).toEqual([`vec:address:${contract},bool:false,bytes:00ff,void:`, 'vec:']);
    expect(scValToNative(scVals[1] as xdr.ScVal)).toEqual([]);

    const invalid: Array<[string, RegExp]> = [
      ['vec:u32:1', /nested vec/],
      ['nope:1', /unknown type "nope"/],
      ['justavalue', /must be a typed entry/],
      ['u32:9999999999', /Vec item 1: Enter an integer between/],
      ['u32:1, symbol:bad-dash', /Vec item 2: Symbols are/],
    ];
    for (const [value, message] of invalid) {
      cleanup();
      const badOnChange = vi.fn<OnChange>();
      render(<ScValArgBuilder onChange={badOnChange} initialArgs={[{ type: 'vec', value }]} />);
      expect(badOnChange).not.toHaveBeenCalled();
      expect(screen.getByRole('alert').textContent).toMatch(message);
    }
  });

  it('switching type gives bool a true/false select and void no value input', () => {
    const onChange = vi.fn<OnChange>();
    render(
      <ScValArgBuilder onChange={onChange} initialArgs={[{ type: 'symbol', value: 'flag' }]} />,
    );

    fireEvent.change(screen.getByLabelText('Argument 1 type'), { target: { value: 'bool' } });
    const boolSelect = screen.getByLabelText('Argument 1 value') as HTMLSelectElement;
    expect(boolSelect.tagName).toBe('SELECT');
    expect(lastCall(onChange)[1]).toEqual(['bool:true']);
    fireEvent.change(boolSelect, { target: { value: 'false' } });
    expect(lastCall(onChange)[1]).toEqual(['bool:false']);
    expect(scValToNative(lastCall(onChange)[0][0] as xdr.ScVal)).toBe(false);

    fireEvent.change(screen.getByLabelText('Argument 1 type'), { target: { value: 'void' } });
    expect(screen.queryByLabelText('Argument 1 value')).toBeNull();
    expect(screen.getByText(/void - no value needed/)).toBeTruthy();
    expect(lastCall(onChange)[1]).toEqual(['void:']);
    expect(scValToNative(lastCall(onChange)[0][0] as xdr.ScVal)).toBeNull();
  });

  it('does not loop or warn when the parent stores args in state via an inline onChange', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Harness(): React.ReactElement {
      const [serialized, setSerialized] = useState<string[]>([]);
      return (
        <div>
          <ScValArgBuilder
            initialArgs={[{ type: 'symbol', value: 'transfer' }]}
            onChange={(_scVals, next) => setSerialized(next)}
          />
          <output>{serialized.join(' ')}</output>
        </div>
      );
    }
    render(<Harness />);
    expect(screen.getByText('symbol:transfer')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Argument 1 value'), {
      target: { value: 'approve' },
    });
    expect(screen.getByText('symbol:approve')).toBeTruthy();
    const actWarnings = consoleError.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === 'string' && arg.includes('not wrapped in act')),
    );
    expect(actWarnings).toEqual([]);
  });
});
