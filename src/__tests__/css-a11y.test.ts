import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function cssFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? cssFiles(path) : entry.name.endsWith('.css') ? [path] : [];
  });
}

describe('reduced motion accessibility', () => {
  it('resets widget animation and transition effects for every widget descendant', () => {
    const files = cssFiles(resolve(process.cwd(), 'src'));
    const allCss = files.map((file) => readFileSync(file, 'utf8')).join('\n');
    const themeCss = readFileSync(resolve(process.cwd(), 'src/styles/theme.css'), 'utf8');
    const reducedMotion = themeCss.match(
      /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([\s\S]*?)\n\}/i,
    )?.[1];
    const keyframes = [...allCss.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/g)].map(
      (match) => match[1],
    );

    expect(reducedMotion).toBeDefined();
    expect(reducedMotion).toMatch(/animation\s*:\s*none\s*!important/i);
    expect(reducedMotion).toMatch(/transition\s*:\s*none\s*!important/i);
    expect(reducedMotion).toMatch(/scroll-behavior\s*:\s*auto\s*!important/i);
    if (keyframes.length > 0) expect(reducedMotion).toMatch(/\)\s*\*/);
  });
});
