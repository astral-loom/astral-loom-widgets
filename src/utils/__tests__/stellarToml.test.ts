import { describe, expect, it } from 'vitest';
import { hasCurrency, parseCurrencies } from '../stellarToml';

const ISSUER_A = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const ISSUER_B = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

describe('parseCurrencies', () => {
  it('reads code and issuer from every CURRENCIES table', () => {
    const toml = `
VERSION = "2.0.0"

[[CURRENCIES]]
code = "USDC"
issuer = "${ISSUER_A}"
display_decimals = 2

[[CURRENCIES]]
code = "EURC"
issuer = "${ISSUER_B}"
`;
    expect(parseCurrencies(toml)).toEqual([
      { code: 'USDC', issuer: ISSUER_A },
      { code: 'EURC', issuer: ISSUER_B },
    ]);
  });

  it('ignores comments, single quotes and CRLF line endings', () => {
    const toml = [
      '# header comment',
      '[[CURRENCIES]] # trailing comment',
      `code = 'USDC' # the code`,
      `issuer = "${ISSUER_A}"`,
    ].join('\r\n');
    expect(parseCurrencies(toml)).toEqual([{ code: 'USDC', issuer: ISSUER_A }]);
  });

  it('keeps a # that is inside a quoted string', () => {
    const toml = '[[CURRENCIES]]\ncode = "A#B"\nissuer = "G1"\n';
    expect(parseCurrencies(toml)).toEqual([{ code: 'A#B', issuer: 'G1' }]);
  });

  it('does not read keys from other tables', () => {
    const toml = `
[DOCUMENTATION]
code = "WRONG"
issuer = "${ISSUER_B}"

[[CURRENCIES]]
code = "USDC"
issuer = "${ISSUER_A}"

[[VALIDATORS]]
code = "ALSO_WRONG"
`;
    expect(parseCurrencies(toml)).toEqual([{ code: 'USDC', issuer: ISSUER_A }]);
  });

  it('returns an empty list for empty or malformed input', () => {
    expect(parseCurrencies('')).toEqual([]);
    expect(parseCurrencies('not toml at all {{{')).toEqual([]);
    expect(parseCurrencies('[[CURRENCIES]]\ncode = USDC\n')).toEqual([{}]);
  });
});

describe('hasCurrency', () => {
  const currencies = [{ code: 'USDC', issuer: ISSUER_A }];

  it('matches on code and issuer together', () => {
    expect(hasCurrency(currencies, 'USDC', ISSUER_A)).toBe(true);
  });

  it('rejects a same-code entry from a different issuer', () => {
    expect(hasCurrency(currencies, 'USDC', ISSUER_B)).toBe(false);
  });

  it('rejects a different code from the same issuer', () => {
    expect(hasCurrency(currencies, 'EURC', ISSUER_A)).toBe(false);
  });
});
