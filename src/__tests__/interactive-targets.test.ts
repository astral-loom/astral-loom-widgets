import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('interactive target accessibility', () => {
  const theme = readFileSync(resolve(process.cwd(), 'src/styles/theme.css'), 'utf8');

  it('sets minimum desktop and coarse-pointer control targets for every widget', () => {
    for (const widget of [
      '.loom-balance-card',
      '.loom-tx-history',
      '.loom-qr-request',
      '.soroban-contract-ui',
      '.loom-signer-editor',
      '.loom-method-selector',
    ]) {
      expect(theme).toContain(widget);
    }
    expect(theme).toMatch(/min-width:\s*28px/i);
    expect(theme).toMatch(/min-height:\s*28px/i);
    expect(theme).toMatch(/@media\s*\(pointer:\s*coarse\)/i);
    expect(theme).toMatch(/min-width:\s*44px/i);
    expect(theme).toMatch(/min-height:\s*44px/i);
  });

  it('separates adjacent action buttons by at least eight pixels', () => {
    expect(theme).toMatch(
      /:is\(button,\s*\[role='button'\]\)\s*\+\s*:is\(button,\s*\[role='button'\]\)\s*\{[^}]*margin-inline-start:\s*8px/i,
    );
  });
});
