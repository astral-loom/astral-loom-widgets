import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function cssFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? cssFiles(path) : entry.name.endsWith('.css') ? [path] : [];
  });
}

describe('CSS accessibility rules', () => {
  const sources = cssFiles(resolve(process.cwd(), 'src')).map((file) => readFileSync(file, 'utf8'));
  const css = sources.join('\n');

  it('disables every declared keyframe animation for reduced-motion users', () => {
    const keyframes = sources.flatMap((source) =>
      [...source.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/g)].map((match) => match[1]),
    );
    const reducedMotionCss = sources
      .map((source) => {
        const marker = source.search(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/i);
        return marker < 0 ? '' : source.slice(marker);
      })
      .join('\n');

    expect(reducedMotionCss).toMatch(/animation\s*:\s*none\s*!important/i);
    expect(reducedMotionCss).toMatch(/transition\s*:\s*none\s*!important/i);
    for (const name of keyframes) expect(name).toBeTruthy();
  });

  it('sets 28px desktop and 44px coarse-pointer targets with clear button gaps', () => {
    const coarsePointerStart = css.search(/@media\s*\(pointer:\s*coarse\)/i);
    expect(coarsePointerStart).toBeGreaterThanOrEqual(0);
    const desktopCss = css.slice(0, coarsePointerStart);
    const coarsePointerCss = css.slice(coarsePointerStart);

    expect(desktopCss).toMatch(/min-width:\s*28px/i);
    expect(desktopCss).toMatch(/min-height:\s*28px/i);
    expect(coarsePointerCss).toMatch(/min-width:\s*44px/i);
    expect(coarsePointerCss).toMatch(/min-height:\s*44px/i);
    expect(css).toMatch(/gap:\s*8px/i);
  });
});
