import { describe, expect, it } from 'vitest';
import { parseContractSpec } from '../contract-spec';

describe('parseContractSpec', () => {
  it('reports hasSpec=false for a WASM without contractspecv0', () => {
    const result = parseContractSpec(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
    expect(result.hasSpec).toBe(false);
    expect(result.functions).toEqual([]);
  });
  it('parses an empty spec section', () => {
    const name = new TextEncoder().encode('contractspecv0');
    const bytes = new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      0x00, name.length + 2, name.length, ...name, 0x00,
    ]);
    const result = parseContractSpec(bytes);
    expect(result.hasSpec).toBe(true);
    expect(result.functions).toEqual([]);
  });
});
