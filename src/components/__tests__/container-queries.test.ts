import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// happy-dom does not evaluate CSS container queries, so assert the stylesheet contract directly.
const read = (file: string) => readFileSync(resolve(__dirname, '..', file), 'utf8');

describe('container query styles', () => {
  it.each([
    ['TransactionHistory.css', '.loom-tx-history', '480px'],
    ['BalanceCard.css', '.loom-balance-card', '360px'],
    ['SorobanContractUI.css', '.soroban-contract-ui', '360px'],
  ])('%s makes %s an inline-size container with a narrow @container rule', (file, root, width) => {
    const css = read(file);
    const rootRule = new RegExp(
      `${root.replace('.', '\\.')}\\s*\\{[^}]*container-type:\\s*inline-size`,
    );
    expect(css).toMatch(rootRule);
    expect(css).toContain(`@container (max-width: ${width})`);
  });

  it('stacks TransactionHistory cells into labeled cards without hiding the header from AT', () => {
    const css = read('TransactionHistory.css');
    expect(css).toContain('content: attr(data-label)');
    // Generated label text is given empty alt text so it is not announced twice.
    expect(css).toContain("content: attr(data-label) / ''");
    expect(css).not.toMatch(/thead\s*\{[^}]*display:\s*none/);
  });
});
