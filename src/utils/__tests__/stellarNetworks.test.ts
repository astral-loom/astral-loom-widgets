import { describe, expect, it } from 'vitest';
import { HORIZON_URLS, resolveHorizonUrl } from '../stellarNetworks';

describe('resolveHorizonUrl', () => {
  it('uses the preset for a known network', () => {
    expect(resolveHorizonUrl('testnet')).toBe(HORIZON_URLS.testnet?.replace(/\/+$/, ''));
    expect(resolveHorizonUrl('mainnet')).toBe(HORIZON_URLS.mainnet?.replace(/\/+$/, ''));
  });

  it('falls back to testnet for an unknown network', () => {
    expect(resolveHorizonUrl('not-a-network')).toBe(resolveHorizonUrl('testnet'));
  });

  it('prefers a trimmed override over the preset', () => {
    expect(resolveHorizonUrl('testnet', '  https://horizon.example.test  ')).toBe(
      'https://horizon.example.test',
    );
  });

  it('ignores a blank override', () => {
    expect(resolveHorizonUrl('testnet', '   ')).toBe(resolveHorizonUrl('testnet'));
  });

  it('strips any number of trailing slashes, and only trailing ones', () => {
    expect(resolveHorizonUrl('testnet', 'https://h.example.test/')).toBe('https://h.example.test');
    expect(resolveHorizonUrl('testnet', 'https://h.example.test////')).toBe(
      'https://h.example.test',
    );
    expect(resolveHorizonUrl('testnet', 'https://h.example.test/a//b/')).toBe(
      'https://h.example.test/a//b',
    );
  });

  it('stays fast on a very long run of slashes (the input CodeQL flagged)', () => {
    const hostile = `https://h.example.test${'/'.repeat(200_000)}x${'/'.repeat(200_000)}`;
    const started = performance.now();
    const result = resolveHorizonUrl('testnet', hostile);
    const elapsed = performance.now() - started;

    expect(result).toBe(`https://h.example.test${'/'.repeat(200_000)}x`);
    expect(elapsed).toBeLessThan(500);
  });

  it('returns an empty string only when everything is a slash', () => {
    expect(resolveHorizonUrl('testnet', '///')).toBe('');
  });
});
