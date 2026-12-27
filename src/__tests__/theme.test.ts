import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LOOM_THEME_DEFAULTS,
  LOOM_THEME_TOKENS,
  buildLoomThemeCss,
  isLoomThemeToken,
  loomThemeStyle,
  sanitizeLoomThemeOverrides,
} from '../theme';

const themeCss = readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8');

/** Parses `--loom-*` declarations from one rule block of theme.css. */
function parseBlock(selector: string): Record<string, string> {
  const start = themeCss.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  const block = themeCss.slice(start, themeCss.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/(--loom-[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]?.trim()]),
  );
}

/** Minimal CSS validity check: one rule, balanced braces, `name: value;` lines. */
function expectValidRule(css: string, selector: string): void {
  const lines = css.trimEnd().split('\n');
  expect(lines[0]).toBe(`${selector} {`);
  expect(lines[lines.length - 1]).toBe('}');
  for (const line of lines.slice(1, -1)) {
    expect(line).toMatch(/^ {2}--loom-[a-z-]+: [^;{}]+;$/);
  }
  expect(css.split('{').length - 1).toBe(1);
  expect(css.split('}').length - 1).toBe(1);
}

describe('theme helpers', () => {
  it('keeps LOOM_THEME_DEFAULTS in sync with src/styles/theme.css', () => {
    const light = parseBlock(':root');
    const dark = parseBlock("[data-loom-theme='dark']");
    // The stylesheet now also defines the semantic tokens tracked by the
    // manifest in src/theme/tokens.ts; the original override tokens must
    // remain present with unchanged names and values.
    for (const token of LOOM_THEME_TOKENS) {
      expect(light[token], token).toBe(LOOM_THEME_DEFAULTS.light[token]);
    }
    for (const token of LOOM_THEME_TOKENS) {
      expect(LOOM_THEME_DEFAULTS.dark[token]).toBe(dark[token] ?? light[token]);
    }
  });

  it('builds a valid :root override rule in token order', () => {
    const css = buildLoomThemeCss({
      '--loom-radius': '4px',
      '--loom-accent': '#ff0066',
      '--loom-bg': ' #101010 ',
      '--loom-surface': '#202020',
    });
    expect(css).toBe(
      ':root {\n  --loom-bg: #101010;\n  --loom-surface: #202020;\n  --loom-accent: #ff0066;\n  --loom-radius: 4px;\n}\n',
    );
    expectValidRule(css, ':root');
  });

  it('supports a custom selector', () => {
    const css = buildLoomThemeCss({ '--loom-accent': '#123456' }, "[data-loom-theme='dark']");
    expectValidRule(css, "[data-loom-theme='dark']");
  });

  it('drops unknown tokens, empty values and values that could inject CSS', () => {
    const overrides = {
      '--loom-accent': 'red; } body { display: none',
      '--loom-bg': '',
      '--loom-surface': '#fff /* x */',
      '--loom-text': '<script>',
      '--not-loom': '#000',
      '--loom-radius': '6px',
    };
    expect(sanitizeLoomThemeOverrides(overrides)).toEqual([['--loom-radius', '6px']]);
    expect(buildLoomThemeCss(overrides)).toBe(':root {\n  --loom-radius: 6px;\n}\n');
    expect(buildLoomThemeCss({})).toBe('');
  });

  it('produces an inline style object for live previews', () => {
    expect(
      loomThemeStyle({ '--loom-accent': '#ff0066', '--loom-radius': '2px', bogus: 'x' }),
    ).toEqual({ '--loom-accent': '#ff0066', '--loom-radius': '2px' });
  });

  it('recognises theme tokens', () => {
    expect(isLoomThemeToken('--loom-accent')).toBe(true);
    expect(isLoomThemeToken('--loom-unknown')).toBe(false);
  });
});
