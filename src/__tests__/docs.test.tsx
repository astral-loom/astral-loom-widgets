import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import * as widgets from '../index';

// Vitest runs with the package root as the working directory.
const ROOT = process.cwd();
const COMPONENTS_DOC = resolve(ROOT, 'docs/COMPONENTS.md');
const THEMING_DOC = resolve(ROOT, 'docs/THEMING.md');
const SRC_DIR = resolve(ROOT, 'src');
const THEME_CSS = resolve(ROOT, 'src/styles/theme.css');
const README = resolve(ROOT, 'README.md');

const componentsDoc = readFileSync(COMPONENTS_DOC, 'utf8');
const themingDoc = readFileSync(THEMING_DOC, 'utf8');

/** PascalCase function exports from the package root, i.e. the widgets. */
function exportedComponents(): string[] {
  return Object.keys(widgets).filter(
    (name) =>
      /^[A-Z]/.test(name) && typeof (widgets as Record<string, unknown>)[name] === 'function',
  );
}

/** `FooProps` interface body for a component, or `null` when it has none. */
function walkTsx(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsx(full));
    else if (entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function propsInterface(component: string): string | null {
  const files = walkTsx(SRC_DIR);
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const match = source.match(
      new RegExp(`export interface ${component}Props\\s*{([\\s\\S]*?)\\n}`, 'm'),
    );
    if (match) return match[1];
  }
  return null;
}

/** Prop names declared in an interface body, ignoring JSDoc and comments. */
function declaredProps(interfaceBody: string): string[] {
  const withoutComments = interfaceBody.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  return Array.from(withoutComments.matchAll(/^\s{2}([A-Za-z_]\w*)\??:/gm)).map(
    (match) => match[1],
  );
}

describe('docs/COMPONENTS.md', () => {
  it('exists and is not a stub', () => {
    expect(componentsDoc.length).toBeGreaterThan(2000);
  });

  it('documents every component exported from src/index.ts', () => {
    const missing = exportedComponents().filter(
      (component) => !componentsDoc.includes(`<${component} />`),
    );
    expect(missing).toEqual([]);
  });

  it('covers more than the current five widgets so new exports are caught', () => {
    expect(exportedComponents().length).toBeGreaterThanOrEqual(5);
  });

  it('lists every prop of every component props interface', () => {
    const undocumented: string[] = [];

    for (const component of exportedComponents()) {
      const body = propsInterface(component);
      expect(body, `missing ${component}Props interface`).not.toBeNull();
      for (const prop of declaredProps(body as string)) {
        if (!componentsDoc.includes(`\`${prop}\``)) {
          undocumented.push(`${component}.${prop}`);
        }
      }
    }

    expect(undocumented).toEqual([]);
  });

  it('documents the error states of components that can fail', () => {
    for (const component of ['BalanceCard', 'TransactionHistory', 'QRPaymentRequest']) {
      expect(componentsDoc).toContain(`## \`<${component} />\``);
    }
    expect(componentsDoc).toContain('### Error states');
    expect(componentsDoc).toContain('Invalid Stellar public key.');
    expect(componentsDoc).toContain('Invalid Stellar address');
    expect(componentsDoc).toContain('Invalid Soroban Contract ID');
  });
});

describe('docs/THEMING.md', () => {
  const themeCss = readFileSync(THEME_CSS, 'utf8');
  const definedTokens = Array.from(themeCss.matchAll(/^\s*(--loom-[\w-]+):/gm)).map(
    (match) => match[1],
  );
  const uniqueTokens = Array.from(new Set(definedTokens));

  it('exists and lists every --loom-* token defined in theme.css', () => {
    expect(uniqueTokens.length).toBeGreaterThan(5);
    expect(uniqueTokens.filter((token) => !themingDoc.includes(token))).toEqual([]);
  });

  it('documents both shipped themes', () => {
    expect(themingDoc).toContain(`data-loom-theme='dark'`);
    expect(themingDoc).toContain('Light');
    expect(themingDoc).toContain('Dark');
  });

  it('documents Tailwind, RTL, density and high-contrast recipes', () => {
    for (const section of ['Tailwind integration', 'RTL', 'Density', 'High contrast']) {
      expect(themingDoc).toContain(section);
    }
  });
});

describe('README cross-links', () => {
  const readme = readFileSync(README, 'utf8');

  it('links to both documentation files', () => {
    expect(readme).toContain('docs/COMPONENTS.md');
    expect(readme).toContain('docs/THEMING.md');
  });
});
