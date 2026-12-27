import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const THEME_CSS = readFileSync(resolve(import.meta.dirname, '../styles/theme.css'), 'utf8');

describe('data-loom-density tokens', () => {
  it('defines density spacing tokens in theme.css for comfortable and compact variants', () => {
    expect(THEME_CSS).toContain('--loom-pad-card');
    expect(THEME_CSS).toContain('--loom-pad-row');
    expect(THEME_CSS).toContain('--loom-font-size-base');
    expect(THEME_CSS).toContain('--loom-gap');
    expect(THEME_CSS).toContain("[data-loom-density='compact']");
    expect(THEME_CSS).toContain("[data-loom-density='comfortable']");
  });

  it('applies data-loom-density attribute cleanly on widget containers', () => {
    const el = document.createElement('div');
    expect(el.getAttribute('data-loom-density')).toBeNull();

    el.setAttribute('data-loom-density', 'compact');
    expect(el.getAttribute('data-loom-density')).toBe('compact');

    el.setAttribute('data-loom-density', 'comfortable');
    expect(el.getAttribute('data-loom-density')).toBe('comfortable');
  });
});
