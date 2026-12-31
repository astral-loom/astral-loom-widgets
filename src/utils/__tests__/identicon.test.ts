import { describe, expect, it } from 'vitest';
import { StrKey } from '@stellar/stellar-sdk';
import { generateIdenticon } from '../identicon';

const ACCOUNT = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 7));
const MUXED = 'MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFJJAM';

describe('generateIdenticon', () => {
  it('creates stable mirrored patterns for the same valid address', () => {
    const first = generateIdenticon(ACCOUNT);
    const second = generateIdenticon(ACCOUNT);
    expect(second).toEqual(first);
    expect(first.kind).toBe('account');
    expect(first.cells.length).toBeGreaterThan(0);
    expect(
      first.cells.every(({ x, y }) =>
        first.cells.some((cell) => cell.x === 32 - x && cell.y === y),
      ),
    ).toBe(true);
  });

  it('identifies accounts, contracts, and muxed accounts separately', () => {
    expect(generateIdenticon(ACCOUNT).kind).toBe('account');
    expect(generateIdenticon(CONTRACT).kind).toBe('contract');
    expect(generateIdenticon(MUXED).kind).toBe('muxed');
  });

  it('rejects malformed or checksum-invalid addresses', () => {
    expect(generateIdenticon('GNOTAREALADDRESS').kind).toBe('invalid');
    expect(generateIdenticon(`${ACCOUNT.slice(0, -1)}A`).kind).toBe('invalid');
  });
});
