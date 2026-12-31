import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LOOM_DARK_THEME_TOKENS,
  LOOM_HIGH_CONTRAST_THEME_TOKENS,
  LOOM_LAYOUT_TOKENS,
  LOOM_LIGHT_THEME_TOKENS,
  LOOM_SEMANTIC_TOKENS,
  LOOM_THEME_TOKEN_MANIFEST,
  LOOM_THEME_TOKEN_VALUES,
  isLoomThemeTokenName,
} from '../tokens';

const themeCss = readFileSync(resolve(__dirname, '../../styles/theme.css'), 'utf8');

interface Rule {
  selector: string;
  body: string;
}

/** Minimal rule parser, mirroring the static audit approach used elsewhere. */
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

const BASE_TOKENS = [
  '--loom-bg',
  '--loom-surface',
  '--loom-border',
  '--loom-text',
  '--loom-text-muted',
  '--loom-accent',
  '--loom-accent-hover',
  '--loom-success',
  '--loom-success-bg',
  '--loom-danger',
  '--loom-danger-bg',
  '--loom-radius',
  '--loom-font',
] as const;

const NEW_TOKENS = [
  '--loom-warning',
  '--loom-warning-bg',
  '--loom-info',
  '--loom-info-bg',
  '--loom-focus-ring-width',
  '--loom-focus-ring-offset',
  '--loom-focus-ring-color',
  '--loom-font-mono',
  '--loom-shadow-sm',
  '--loom-shadow-md',
  '--loom-space-1',
  '--loom-space-2',
  '--loom-space-3',
  '--loom-space-4',
  '--loom-space-5',
  '--loom-space-6',
  '--loom-radius-sm',
  '--loom-radius-md',
  '--loom-radius-lg',
] as const;

describe('LOOM_THEME_TOKEN_MANIFEST', () => {
  it('stays in sync with src/styles/theme.css', () => {
    const light = tokensFor(':root');
    expect(Object.keys(light).sort()).toEqual([...LOOM_THEME_TOKEN_MANIFEST].sort());
    expect(LOOM_LIGHT_THEME_TOKENS).toEqual(light);

    const dark = tokensFor("[data-loom-theme='dark']");
    for (const token of LOOM_THEME_TOKEN_MANIFEST) {
      expect(LOOM_DARK_THEME_TOKENS[token], token).toBe(dark[token] ?? light[token]);
    }

    const highContrast = tokensFor("[data-loom-theme='high-contrast']");
    for (const token of LOOM_THEME_TOKEN_MANIFEST) {
      expect(LOOM_HIGH_CONTRAST_THEME_TOKENS[token], token).toBe(
        highContrast[token] ?? light[token],
      );
    }
  });

  it('covers every base token plus the semantic additions', () => {
    for (const token of [...BASE_TOKENS, ...NEW_TOKENS]) {
      expect(isLoomThemeTokenName(token), token).toBe(true);
    }
    expect(isLoomThemeTokenName('--loom-not-a-token')).toBe(false);
    expect(new Set(LOOM_THEME_TOKEN_MANIFEST).size).toBe(LOOM_THEME_TOKEN_MANIFEST.length);
    expect(LOOM_THEME_TOKEN_VALUES.light).toBe(LOOM_LIGHT_THEME_TOKENS);
    expect(LOOM_THEME_TOKEN_VALUES.dark).toBe(LOOM_DARK_THEME_TOKENS);
    expect(LOOM_THEME_TOKEN_VALUES['high-contrast']).toBe(LOOM_HIGH_CONTRAST_THEME_TOKENS);
  });

  it('groups semantic and layout tokens', () => {
    expect(LOOM_SEMANTIC_TOKENS).toEqual([
      '--loom-warning',
      '--loom-warning-bg',
      '--loom-info',
      '--loom-info-bg',
    ]);
    expect(LOOM_LAYOUT_TOKENS).toContain('--loom-font-mono');
    expect(LOOM_LAYOUT_TOKENS).toContain('--loom-space-6');
    expect(LOOM_LAYOUT_TOKENS).toContain('--loom-radius-lg');
  });

  it('defines the spacing scale, radii, mono font, and shadows in every theme', () => {
    for (const values of Object.values(LOOM_THEME_TOKEN_VALUES)) {
      expect(values['--loom-space-1']).toBe('4px');
      expect(values['--loom-space-6']).toBe('32px');
      expect(values['--loom-radius-sm']).toBe('6px');
      expect(values['--loom-radius-md']).toBe('8px');
      expect(values['--loom-radius-lg']).toBe('14px');
      expect(values['--loom-font-mono']).toContain('ui-monospace');
      expect(values['--loom-shadow-sm']).toMatch(/^0 1px 2px /);
      expect(values['--loom-shadow-md']).toMatch(/^0 4px 12px /);
    }
  });
});

describe('semantic token contrast (WCAG AA)', () => {
  const pairs: Array<[string, string]> = [
    ['--loom-warning', '--loom-warning-bg'],
    ['--loom-warning', '--loom-bg'],
    ['--loom-warning', '--loom-surface'],
    ['--loom-info', '--loom-info-bg'],
    ['--loom-info', '--loom-bg'],
    ['--loom-info', '--loom-surface'],
  ];

  it.each(['light', 'dark'] as const)('%s pairs meet AA 4.5:1', (theme) => {
    const values = LOOM_THEME_TOKEN_VALUES[theme];
    for (const [fg, bg] of pairs) {
      expect(contrast(values[fg], values[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(values['--loom-focus-ring-color'], values['--loom-bg'])).toBeGreaterThanOrEqual(
      3,
    );
    expect(
      contrast(values['--loom-focus-ring-color'], values['--loom-surface']),
    ).toBeGreaterThanOrEqual(3);
  });
});
