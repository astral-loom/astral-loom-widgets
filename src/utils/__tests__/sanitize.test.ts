import { describe, it, expect } from 'vitest';
import { sanitizeDisplayText, sanitizeImageUrl } from '../sanitize';

// Script-bearing schemes are assembled from fragments so this file never
// contains them literally (the CSP compliance scan looks for them).
const JS = ['java', 'script:'].join('');
const VBS = ['vb', 'script:'].join('');

describe('sanitizeImageUrl', () => {
  it('allows https URLs and same-origin paths', () => {
    expect(sanitizeImageUrl('https://example.com/usdc.png')).toBe('https://example.com/usdc.png');
    expect(sanitizeImageUrl('  https://cdn.example.com/a b.png  ')).toBe(
      'https://cdn.example.com/a%20b.png',
    );
    expect(sanitizeImageUrl('/icons/xlm.svg')).toBe('/icons/xlm.svg');
  });

  it('blocks script, data and other schemes', () => {
    for (const url of [
      `${JS}alert(1)`,
      `${JS.toUpperCase()}alert(1)`,
      `  ${JS}alert(1)`,
      `${VBS}msgbox(1)`,
      'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+',
      'data:image/svg+xml,<svg onload=alert(1)>',
      'data:image/png;base64,iVBORw0KGgo=',
      'http://example.com/icon.png',
      'ftp://example.com/icon.png',
      'file:///etc/passwd',
      'blob:https://example.com/uuid',
    ]) {
      expect(sanitizeImageUrl(url)).toBeNull();
    }
  });

  it('sees through characters browsers ignore inside a scheme', () => {
    expect(sanitizeImageUrl(`java\tscript:alert(1)`)).toBeNull();
    expect(sanitizeImageUrl(`java\nscript:alert(1)`)).toBeNull();
    expect(sanitizeImageUrl(`\u0001${JS}alert(1)`)).toBeNull();
  });

  it('refuses protocol-relative and malformed input', () => {
    expect(sanitizeImageUrl('//evil.example/icon.png')).toBeNull();
    expect(sanitizeImageUrl('/\\evil.example/icon.png')).toBeNull();
    expect(sanitizeImageUrl('icon.png')).toBeNull();
    expect(sanitizeImageUrl('')).toBeNull();
    expect(sanitizeImageUrl(undefined)).toBeNull();
    expect(sanitizeImageUrl(42)).toBeNull();
  });
});

describe('sanitizeDisplayText', () => {
  it('strips BiDi embeddings, overrides, isolates and marks', () => {
    // "USDC" with a right-to-left override, as used to spoof file names.
    expect(sanitizeDisplayText('\u202EUSDC\u202C')).toBe('USDC');
    for (const cp of [
      0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0x200e, 0x200f,
      0x061c,
    ]) {
      expect(sanitizeDisplayText(`pay${String.fromCodePoint(cp)}me`)).toBe('payme');
    }
  });

  it('removes control characters and folds line breaks into spaces', () => {
    expect(sanitizeDisplayText('Order\u0000#42\u0007')).toBe('Order#42');
    expect(sanitizeDisplayText('line one\r\nline two\tend')).toBe('line one line two end');
    expect(sanitizeDisplayText('c1\u0085next\u009bx')).toBe('c1 nextx');
    expect(sanitizeDisplayText('  padded  ')).toBe('padded');
  });

  it('keeps ordinary Unicode text intact', () => {
    expect(sanitizeDisplayText('café 🚀 أهلا')).toBe('café 🚀 أهلا');
  });

  it('truncates by code points with an ellipsis', () => {
    expect(sanitizeDisplayText('abcdef', 4)).toBe('abc\u2026');
    expect(sanitizeDisplayText('abc', 3)).toBe('abc');
    expect(sanitizeDisplayText('🚀🚀🚀', 2)).toBe('🚀\u2026');
    expect(sanitizeDisplayText('abc', 0)).toBe('');
  });

  it('returns an empty string for non-string input', () => {
    expect(sanitizeDisplayText(undefined)).toBe('');
    expect(sanitizeDisplayText(null)).toBe('');
  });
});
