import { StrKey } from '@stellar/stellar-sdk';

export type IdenticonKind = 'account' | 'contract' | 'muxed' | 'invalid';

export interface IdenticonCell {
  x: number;
  y: number;
}

export interface IdenticonData {
  kind: IdenticonKind;
  hue: number;
  cells: IdenticonCell[];
}

function hashAddress(address: string): number {
  let hash = 2166136261;
  for (let index = 0; index < address.length; index += 1) {
    hash ^= address.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function getIdenticonKind(address: string): IdenticonKind {
  if (StrKey.isValidEd25519PublicKey(address)) return 'account';
  if (StrKey.isValidContract(address)) return 'contract';
  if (StrKey.isValidMed25519PublicKey(address)) return 'muxed';
  return 'invalid';
}

/** Create a stable, mirrored geometric pattern for a Stellar StrKey. */
export function generateIdenticon(address: string): IdenticonData {
  const normalizedAddress = address.trim();
  const kind = getIdenticonKind(normalizedAddress);
  if (kind === 'invalid') {
    return { kind, hue: 0, cells: [] };
  }

  const seed = hashAddress(normalizedAddress);
  let random = seed || 1;
  const cells: IdenticonCell[] = [];

  for (let row = 0; row < 5; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      random ^= random << 13;
      random ^= random >>> 17;
      random ^= random << 5;

      if ((random & 1) === 1) {
        const x = 6 + column * 5;
        const y = 6 + row * 5;
        cells.push({ x, y });
        if (column < 2) cells.push({ x: 26 - column * 5, y });
      }
    }
  }

  return { kind, hue: seed % 360, cells };
}
