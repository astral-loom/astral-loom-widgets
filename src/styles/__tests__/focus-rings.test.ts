import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// happy-dom does not compute styles from stylesheets, so the focus-ring contract is audited
// statically against the CSS and TSX sources.
const SRC = resolve(__dirname, '../..');
const read = (path: string) => readFileSync(resolve(SRC, path), 'utf8');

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

function tokens(selector: string): Record<string, string> {
  const rule = parseRules(read('styles/theme.css')).find((r) => r.selector === selector);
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

const THEMES = [':root', "[data-loom-theme='dark']", "[data-loom-theme='high-contrast']"];

const cssFiles = [
  ...readdirSync(resolve(SRC, 'components'))
    .filter((f) => f.endsWith('.css'))
    .map((f) => `components/${f}`),
  ...readdirSync(resolve(SRC, 'primitives'))
    .filter((f) => f.endsWith('.css'))
    .map((f) => `primitives/${f}`),
];

describe('focus ring tokens', () => {
  it.each(THEMES)('%s defines 2px ring width and offset and a high-contrast color', (theme) => {
    const t = tokens(theme);
    expect(t['--loom-focus-ring-width']).toBe('2px');
    expect(t['--loom-focus-ring-offset']).toBe('2px');
    const color = t['--loom-focus-ring-color'] as string;
    expect(color).toMatch(/^#[0-9a-f]{6}$/i);

    // WCAG 1.4.11: focus indicators need >= 3:1 against adjacent colors.
    const base = tokens(':root');
    const bg = t['--loom-bg'] ?? base['--loom-bg']!;
    const surface = t['--loom-surface'] ?? base['--loom-surface']!;
    expect(contrast(color, bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(color, surface)).toBeGreaterThanOrEqual(3);
  });

  it('uses a distinct ring color per theme', () => {
    const colors = THEMES.map((t) => tokens(t)['--loom-focus-ring-color']);
    expect(new Set(colors).size).toBe(THEMES.length);
  });
});

describe('component stylesheet focus audit', () => {
  it.each(cssFiles)('%s has no outline removal without a :focus-visible replacement', (file) => {
    const rules = parseRules(read(file));
    const removals = rules.filter((r) =>
      /outline(-style)?\s*:\s*(none|0)\b|outline-width\s*:\s*0\b/.test(r.body),
    );
    for (const rule of removals) {
      const base = rule.selector.replace(/:focus(-visible)?/g, '').trim();
      const replacement = rules.find(
        (r) =>
          r.selector.includes(`${base}:focus-visible`) &&
          /outline\s*:\s*[^;]*solid/.test(r.body) &&
          !/outline\s*:\s*(none|0)\b/.test(r.body),
      );
      expect(replacement, `${file}: "${rule.selector}" removes outline`).toBeDefined();
    }
  });

  it.each(cssFiles)('%s :focus-visible rules use the shared ring tokens', (file) => {
    const focusRules = parseRules(read(file)).filter((r) => r.selector.includes(':focus-visible'));
    for (const rule of focusRules) {
      expect(rule.body, rule.selector).toContain('var(--loom-focus-ring-width');
      expect(rule.body, rule.selector).toContain('var(--loom-focus-ring-color');
      expect(rule.body, rule.selector).toContain('var(--loom-focus-ring-offset');
    }
  });

  it.each(
    readdirSync(resolve(SRC, 'components'))
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => f.replace('.tsx', '')),
  )('%s styles every interactive element it renders', (name) => {
    const tsx = read(`components/${name}.tsx`);
    // <CopyButton> renders a <button> through a primitive, so its host CSS must cover buttons too.
    const used = ['a', 'button', 'input', 'select', 'textarea'].filter(
      (tag) =>
        new RegExp(`<${tag}[\\s>]`).test(tsx) || (tag === 'button' && /<CopyButton[\s>]/.test(tsx)),
    );
    if (used.length === 0) return;
    const rules = parseRules(read(`components/${name}.css`)).filter((r) =>
      r.selector.includes(':focus-visible'),
    );
    expect(rules.length, `${name}.css needs a :focus-visible rule`).toBeGreaterThan(0);
    for (const tag of used) {
      const covered = rules.some((r) =>
        new RegExp(`(^|[\\s,(])${tag}(?=[\\s,)])`).test(r.selector.replace(/:is\(/g, '(')),
      );
      expect(covered, `${name}.css :focus-visible must cover <${tag}>`).toBe(true);
    }
  });

  it('keeps the shared CopyButton primitive focus ring on the tokens', () => {
    const rule = parseRules(read('primitives/primitives.css')).find((r) =>
      r.selector.includes('.loom-primitive-copy-btn:focus-visible'),
    );
    expect(rule).toBeDefined();
  });
});
