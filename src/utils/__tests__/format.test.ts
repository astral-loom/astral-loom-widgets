import { describe, it, expect } from 'vitest';
import {
  MAX_STELLAR_STROOPS,
  compareStellarAmounts,
  formatStellarAmount,
  isPositiveStellarAmount,
  parseStellarAmount,
  stroopsToDisplayXlm,
} from '../format';

const MAX_AMOUNT = '922337203685.4775807';

describe('parseStellarAmount', () => {
  it('parses exact stroop counts across the int64 range', () => {
    expect(parseStellarAmount('0')).toBe(0n);
    expect(parseStellarAmount('0.0000001')).toBe(1n);
    expect(parseStellarAmount('10.0000000')).toBe(100_000_000n);
    expect(parseStellarAmount('.5')).toBe(5_000_000n);
    expect(parseStellarAmount('-3.25')).toBe(-32_500_000n);
    expect(parseStellarAmount(MAX_AMOUNT)).toBe(MAX_STELLAR_STROOPS);
  });

  it('keeps digits a float would lose', () => {
    // Number('922337203685.4775807') is 922337203685.4775, so the last stroop vanishes.
    expect(Number(MAX_AMOUNT).toFixed(7)).not.toBe(MAX_AMOUNT);
    expect(parseStellarAmount('922337203685.4775806')).toBe(MAX_STELLAR_STROOPS - 1n);
  });

  it('rejects malformed input instead of rounding it', () => {
    for (const bad of [
      '',
      ' ',
      'abc',
      '1.23456789',
      '1e7',
      '1,000',
      '1..2',
      '--1',
      'NaN',
      'Infinity',
      '0x10',
      null,
      undefined,
      10,
    ]) {
      expect(parseStellarAmount(bad)).toBeNull();
    }
  });
});

describe('formatStellarAmount', () => {
  it('trims trailing zeros by default and keeps exact digits', () => {
    expect(formatStellarAmount('10.0000000')).toBe('10');
    expect(formatStellarAmount('0.0000001')).toBe('0.0000001');
    expect(formatStellarAmount('0')).toBe('0');
    expect(formatStellarAmount('-0.0000000')).toBe('0');
    expect(formatStellarAmount(MAX_AMOUNT)).toBe(MAX_AMOUNT);
  });

  it('honours minDecimals and trimTrailingZeros', () => {
    expect(formatStellarAmount('10', { minDecimals: 2 })).toBe('10.00');
    expect(formatStellarAmount('10.5', { minDecimals: 7, trimTrailingZeros: false })).toBe(
      '10.5000000',
    );
    expect(formatStellarAmount('1.2300000', { trimTrailingZeros: false })).toBe('1.2300000');
  });

  it('rounds half away from zero when maxDecimals cuts digits', () => {
    expect(formatStellarAmount('1.2345678', { maxDecimals: 2 })).toBe('1.23');
    expect(formatStellarAmount('1.2350000', { maxDecimals: 2 })).toBe('1.24');
    expect(formatStellarAmount('-1.2350000', { maxDecimals: 2 })).toBe('-1.24');
    expect(formatStellarAmount('0.9999999', { maxDecimals: 0 })).toBe('1');
    expect(formatStellarAmount('0.0000001', { maxDecimals: 2 })).toBe('0');
  });

  it('groups digits for a locale without touching the decimals', () => {
    expect(formatStellarAmount(MAX_AMOUNT, { locale: 'en-US' })).toBe('922,337,203,685.4775807');
    expect(formatStellarAmount('1234567.0000001', { locale: 'de-DE' })).toBe('1.234.567,0000001');
  });

  it('returns the fallback for malformed input', () => {
    expect(formatStellarAmount('not-a-number')).toBe('-');
    expect(formatStellarAmount(undefined, { fallback: 'n/a' })).toBe('n/a');
  });
});

describe('compareStellarAmounts', () => {
  it('sorts exactly where floats tie', () => {
    const amounts = [MAX_AMOUNT, '922337203685.4775806', '0.0000001', '0', '-1'];
    expect([...amounts].sort(compareStellarAmounts)).toEqual([
      '-1',
      '0',
      '0.0000001',
      '922337203685.4775806',
      MAX_AMOUNT,
    ]);
    // Both round to the same float, so Number would call them equal.
    expect(Number(MAX_AMOUNT)).toBe(Number('922337203685.4775806'));
    expect(compareStellarAmounts('922337203685.4775806', MAX_AMOUNT)).toBeLessThan(0);
  });

  it('treats equal values written differently as equal and sorts malformed last', () => {
    expect(compareStellarAmounts('10', '10.0000000')).toBe(0);
    expect(['bad', '1', 'worse', '0'].sort(compareStellarAmounts)).toEqual([
      '0',
      '1',
      'bad',
      'worse',
    ]);
  });
});

describe('stroopsToDisplayXlm', () => {
  it('converts integer stroops exactly', () => {
    expect(stroopsToDisplayXlm(1n)).toBe('0.0000001');
    expect(stroopsToDisplayXlm('10000000')).toBe('1');
    expect(stroopsToDisplayXlm(0)).toBe('0');
    expect(stroopsToDisplayXlm(MAX_STELLAR_STROOPS)).toBe(MAX_AMOUNT);
  });

  it('refuses values it cannot convert exactly', () => {
    expect(() => stroopsToDisplayXlm(1.5)).toThrow(RangeError);
    expect(() => stroopsToDisplayXlm(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(() => stroopsToDisplayXlm('1.5')).toThrow(RangeError);
  });
});

describe('isPositiveStellarAmount', () => {
  it('accepts the full positive int64 range only', () => {
    expect(isPositiveStellarAmount('0.0000001')).toBe(true);
    expect(isPositiveStellarAmount(MAX_AMOUNT)).toBe(true);
    expect(isPositiveStellarAmount('922337203685.4775808')).toBe(false);
    expect(isPositiveStellarAmount('0')).toBe(false);
    expect(isPositiveStellarAmount('-1')).toBe(false);
    expect(isPositiveStellarAmount('junk')).toBe(false);
  });
});
