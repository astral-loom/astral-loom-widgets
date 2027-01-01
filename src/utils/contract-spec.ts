export type ScSpecType =
  | { kind: 'Address' } | { kind: 'Symbol' } | { kind: 'Bool' }
  | { kind: 'I128' | 'U32' | 'U64' | 'I64' } | { kind: 'Bytes' }
  | { kind: 'Option'; inner: ScSpecType } | { kind: 'Vec'; inner: ScSpecType }
  | { kind: 'Unknown'; name: string };

export interface ScSpecInput { name: string; doc?: string; type: ScSpecType; }
export interface ScSpecFunction { name: string; doc?: string; inputs: ScSpecInput[]; output: ScSpecType[]; }
export interface ContractSpec { functions: ScSpecFunction[]; hasSpec: boolean; }

const SPEC_SECTION_NAME = 'contractspecv0';
const TYPE_MAP: Record<number, ScSpecType> = {
  0: { kind: 'Address' }, 1: { kind: 'Symbol' }, 2: { kind: 'Bool' },
  3: { kind: 'Bytes' }, 4: { kind: 'U32' }, 5: { kind: 'I128' },
  6: { kind: 'U64' }, 7: { kind: 'I64' },
};

function readVarint(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let result = 0; let shift = 0; let pos = offset;
  while (pos < bytes.length) {
    const b = bytes[pos++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  return { value: result >>> 0, next: pos };
}
function readSectionName(bytes: Uint8Array, offset: number): { name: string; next: number } {
  const { value: len, next } = readVarint(bytes, offset);
  return { name: new TextDecoder().decode(bytes.slice(next, next + len)), next: next + len };
}
function decodeType(bytes: Uint8Array, offset: number): { type: ScSpecType; next: number } {
  const tag = bytes[offset];
  if (tag in TYPE_MAP) return { type: TYPE_MAP[tag], next: offset + 1 };
  if (tag === 10) { const inner = decodeType(bytes, offset + 1); return { type: { kind: 'Option', inner: inner.type }, next: inner.next }; }
  if (tag === 11) { const inner = decodeType(bytes, offset + 1); return { type: { kind: 'Vec', inner: inner.type }, next: inner.next }; }
  return { type: { kind: 'Unknown', name: `tag:${tag}` }, next: offset + 1 };
}

export function parseContractSpec(wasm: Uint8Array | ArrayBuffer): ContractSpec {
  const bytes = wasm instanceof Uint8Array ? wasm : new Uint8Array(wasm);
  let offset = 8; let specBytes: Uint8Array | null = null;
  while (offset < bytes.length) {
    const sectionId = bytes[offset++];
    const size = readVarint(bytes, offset); offset = size.next;
    const sectionEnd = offset + size.value;
    if (sectionId === 0) {
      const { name, next } = readSectionName(bytes, offset);
      if (name === SPEC_SECTION_NAME) { specBytes = bytes.slice(next, sectionEnd); break; }
    }
    offset = sectionEnd;
  }
  if (!specBytes) return { functions: [], hasSpec: false };
  const functions: ScSpecFunction[] = [];
  let pos = 0;
  const entries = readVarint(specBytes, pos); pos = entries.next;
  for (let i = 0; i < entries.value && pos < specBytes.length; i++) {
    const variant = specBytes[pos++];
    const nameLen = readVarint(specBytes, pos); pos = nameLen.next;
    const name = new TextDecoder().decode(specBytes.slice(pos, pos + nameLen.value)); pos += nameLen.value;
    const docLen = readVarint(specBytes, pos); pos = docLen.next;
    const doc = docLen.value > 0 ? new TextDecoder().decode(specBytes.slice(pos, pos + docLen.value)) : undefined;
    pos += docLen.value;
    const inputCount = readVarint(specBytes, pos); pos = inputCount.next;
    const inputs: ScSpecInput[] = [];
    for (let j = 0; j < inputCount.value; j++) {
      const inNameLen = readVarint(specBytes, pos); pos = inNameLen.next;
      const inName = new TextDecoder().decode(specBytes.slice(pos, pos + inNameLen.value)); pos += inNameLen.value;
      const t = decodeType(specBytes, pos); inputs.push({ name: inName, type: t.type }); pos = t.next;
    }
    const outputCount = readVarint(specBytes, pos); pos = outputCount.next;
    const output: ScSpecType[] = [];
    for (let j = 0; j < outputCount.value; j++) { const t = decodeType(specBytes, pos); output.push(t.type); pos = t.next; }
    if (variant === 0) functions.push({ name, doc, inputs, output });
  }
  return { functions, hasSpec: true };
}
