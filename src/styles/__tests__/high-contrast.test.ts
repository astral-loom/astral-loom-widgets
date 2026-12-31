import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOM_HIGH_CONTRAST_THEME_TOKENS } from '../../theme/tokens';

// happy-dom does not compute styles from stylesheets, so the high-contrast
// contract is audited statically against theme.css and the token manifest.
const themeCss = readFileSync(resolve(__dirname, '../theme.css'), 'utf8');

interface Rule {
  selector: string;
  body: string;
}

function parseRules(css: string): Rule[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return Array.from(stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g), (m) => ({
    selector: (m[1] ?? '').trim(),
    body: m[2] ?? '',
  }));
}

function tokensFor(selector: string): Record<string, string> {
  const rule = parseRules(themeCss).find((r) => r.selector === selector);
  expect(rule, `theme block ${selector}`).toBeDefined();
  return Object.fromEntries(
    Array.from(rule!.body.matchAll(/(--loom-[\w-]+)\s*:\s*([^;]+);/g), (m) => [
      m[1],
      (m[2] ?? '').trim(),
    ]),
  );
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const AAA = 7;

describe('high-contrast theme preset', () => {
  it('defines a complete token block in src/styles/theme.css', () => {
    const block = tokensFor("[data-loom-theme='high-contrast']");
    for (const token of Object.keys(LOOM_HIGH_CONTRAST_THEME_TOKENS)) {
      expect(block[token] ?? tokensFor(':root')[token], token).toBe(
        LOOM_HIGH_CONTRAST_THEME_TOKENS[token],
      );
    }
    expect(block['--loom-border']).toBe('#000000');
    expect(block['--loom-focus-ring-width']).toBe('2px');
    expect(block['--loom-focus-ring-offset']).toBe('2px');
  });

  it('meets WCAG AAA 7:1 for every paired text/surface token', () => {
    const t = LOOM_HIGH_CONTRAST_THEME_TOKENS;
    const pairs: Array<[string, string]> = [
      ['--loom-text', '--loom-bg'],
      ['--loom-text', '--loom-surface'],
      ['--loom-text-muted', '--loom-bg'],
      ['--loom-text-muted', '--loom-surface'],
      ['--loom-accent', '--loom-bg'],
      ['--loom-accent', '--loom-surface'],
      ['--loom-accent-hover', '--loom-bg'],
      ['--loom-accent-hover', '--loom-surface'],
      ['--loom-success', '--loom-success-bg'],
      ['--loom-success', '--loom-bg'],
      ['--loom-success', '--loom-surface'],
      ['--loom-danger', '--loom-danger-bg'],
      ['--loom-danger', '--loom-bg'],
      ['--loom-danger', '--loom-surface'],
      ['--loom-warning', '--loom-warning-bg'],
      ['--loom-warning', '--loom-bg'],
      ['--loom-warning', '--loom-surface'],
      ['--loom-info', '--loom-info-bg'],
      ['--loom-info', '--loom-bg'],
      ['--loom-info', '--loom-surface'],
      ['--loom-focus-ring-color', '--loom-bg'],
      ['--loom-focus-ring-color', '--loom-surface'],
    ];
    for (const [fg, bg] of pairs) {
      expect(contrast(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(AAA);
    }
    // Button labels are white on the accent fill in every theme.
    expect(contrast('#ffffff', t['--loom-accent'])).toBeGreaterThanOrEqual(AAA);
    expect(contrast('#ffffff', t['--loom-accent-hover'])).toBeGreaterThanOrEqual(AAA);
    // Borders are non-text UI: WCAG 1.4.11 requires at least 3:1.
    expect(contrast(t['--loom-border'], t['--loom-bg'])).toBeGreaterThanOrEqual(3);
    expect(contrast(t['--loom-border'], t['--loom-surface'])).toBeGreaterThanOrEqual(3);
  });

  it('ships @media (forced-colors: active) refinements', () => {
    const marker = themeCss.indexOf('@media (forced-colors: active)');
    expect(marker).toBeGreaterThanOrEqual(0);
    const forced = themeCss.slice(marker);
    expect(forced).toContain('--loom-border: CanvasText');
    expect(forced).toContain('--loom-focus-ring-color: Highlight');
    expect(forced).toContain('border: 1px solid ButtonText');
    expect(forced).toContain('outline: 2px solid Highlight');
    expect(forced).toContain("[data-loom-theme='high-contrast']");
    expect(forced).toContain('.soroban-contract-ui');
  });
});
