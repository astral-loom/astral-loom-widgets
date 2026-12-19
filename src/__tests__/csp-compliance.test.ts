/**
 * Static guard for strict Content Security Policy compatibility.
 *
 * The widgets must run under `script-src 'self'` and `style-src 'self'` with
 * no `'unsafe-eval'` and no `'unsafe-inline'` (see docs/SECURITY.md). Nothing
 * in the shipped code may evaluate strings as code, inject raw HTML, carry a
 * script URL, or set inline `style` attributes. This test scans the component
 * sources in `src/` and the built bundle in `dist/` for those patterns, so a
 * regression fails CI instead of a host page's CSP report.
 *
 * Patterns are assembled from fragments so this file does not match itself.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');

const word = (...parts: string[]) => parts.join('');

interface Rule {
  name: string;
  pattern: RegExp;
}

/** Forbidden in source and bundle alike: string-to-code, raw HTML, script URLs. */
const CODE_RULES: Rule[] = [
  { name: 'eval()', pattern: new RegExp(`\\b${word('ev', 'al')}\\s*\\(`) },
  { name: 'new Function()', pattern: new RegExp(`\\bnew\\s+${word('Func', 'tion')}\\s*\\(`) },
  { name: 'dangerouslySetInnerHTML', pattern: new RegExp(word('dangerously', 'SetInnerHTML')) },
  { name: 'innerHTML/outerHTML assignment', pattern: new RegExp(`\\.(inner|outer)${'HTML'}\\s*=`) },
  { name: 'insertAdjacentHTML', pattern: new RegExp(word('insertAdjacent', 'HTML')) },
  { name: 'document.write', pattern: new RegExp(`document\\.${word('wri', 'te')}(ln)?\\s*\\(`) },
  {
    name: 'string timer callback',
    pattern: new RegExp(`\\bset(Timeout|Interval)\\s*\\(\\s*['"\`]`),
  },
  { name: 'javascript: URL', pattern: new RegExp(word('java', 'script:'), 'i') },
  { name: 'vbscript: URL', pattern: new RegExp(word('vb', 'script:'), 'i') },
];

/** Forbidden in component source only: inline style attributes need 'unsafe-inline'. */
const SOURCE_ONLY_RULES: Rule[] = [{ name: 'inline style attribute', pattern: /\bstyle=\{/ }];

function filesUnder(dir: string, keep: (path: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      out.push(...filesUnder(path, keep));
    } else if (keep(path)) {
      out.push(path);
    }
  }
  return out.sort();
}

function violations(files: string[], rules: Rule[]): string[] {
  const found: string[] = [];
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of rules) {
        if (rule.pattern.test(line)) {
          found.push(`${relative(ROOT, file)}:${index + 1} ${rule.name}`);
        }
      }
    });
  }
  return found;
}

const isTestPath = (path: string) =>
  path.includes(`${sep}__tests__${sep}`) || /\.test\.tsx?$/.test(path);

const sourceFiles = filesUnder(SRC, (path) => /\.(tsx?|css)$/.test(path) && !isTestPath(path));

describe('CSP compliance', () => {
  it('scans every component and utility source file', () => {
    const names = sourceFiles.map((path) => relative(SRC, path).split(sep).join('/'));
    expect(names).toEqual(
      expect.arrayContaining([
        'components/AssetBadge.tsx',
        'components/BalanceCard.tsx',
        'components/QRPaymentRequest.tsx',
        'components/SorobanContractUI.tsx',
        'components/TransactionHistory.tsx',
        'utils/sanitize.ts',
        'utils/format.ts',
      ]),
    );
  });

  it('src/ contains no eval, raw HTML, script URLs or inline styles', () => {
    expect(violations(sourceFiles, [...CODE_RULES, ...SOURCE_ONLY_RULES])).toEqual([]);
  });

  it('each rule catches the pattern it names', () => {
    const samples: Record<string, string> = {
      'eval()': `${word('ev', 'al')}(code)`,
      'new Function()': `new ${word('Func', 'tion')}('return 1')`,
      dangerouslySetInnerHTML: `<div ${word('dangerously', 'SetInnerHTML')}={x} />`,
      'innerHTML/outerHTML assignment': `el.${'inner'}HTML = x`,
      insertAdjacentHTML: `el.${word('insertAdjacent', 'HTML')}('beforeend', x)`,
      'document.write': `document.${word('wri', 'te')}(x)`,
      'string timer callback': `setTimeout('alert(1)', 0)`,
      'javascript: URL': `href="${word('Java', 'Script:')}void(0)"`,
      'vbscript: URL': `src="${word('vb', 'script:')}x"`,
      'inline style attribute': `<div style={{ color: 'red' }} />`,
    };
    for (const rule of [...CODE_RULES, ...SOURCE_ONLY_RULES]) {
      expect(rule.pattern.test(samples[rule.name]), rule.name).toBe(true);
    }
  });

  // CI runs `npm run build` before `npm test`, so dist/ is always present
  // there. A local run without a build skips this check rather than fail.
  const hasDist = existsSync(DIST);
  it.skipIf(!hasDist && !process.env.CI)('the built dist/ bundle is clean too', () => {
    expect(hasDist, 'dist/ is missing: run `npm run build` before `npm test`').toBe(true);
    const bundleFiles = filesUnder(DIST, (path) => /\.(c?js|mjs|css)$/.test(path));
    expect(bundleFiles.length).toBeGreaterThan(0);
    expect(violations(bundleFiles, CODE_RULES)).toEqual([]);
  });
});
