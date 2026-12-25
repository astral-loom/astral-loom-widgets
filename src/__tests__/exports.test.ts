import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');
const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
  exports: Record<
    string,
    | string
    | {
        import?: { types?: string; default?: string };
        require?: { types?: string; default?: string };
      }
  >;
};

describe('package.json exports', () => {
  it('declares all modular CSS subpath exports alongside styles.css', () => {
    expect(pkg.exports['./styles.css']).toBe('./dist/index.css');
    expect(pkg.exports['./styles/theme.css']).toBe('./dist/styles/theme.css');
    expect(pkg.exports['./styles/BalanceCard.css']).toBe('./dist/styles/BalanceCard.css');
    expect(pkg.exports['./styles/TransactionHistory.css']).toBe(
      './dist/styles/TransactionHistory.css',
    );
    expect(pkg.exports['./styles/QRPaymentRequest.css']).toBe('./dist/styles/QRPaymentRequest.css');
    expect(pkg.exports['./styles/AssetBadge.css']).toBe('./dist/styles/AssetBadge.css');
    expect(pkg.exports['./styles/SorobanContractUI.css']).toBe(
      './dist/styles/SorobanContractUI.css',
    );
  });

  it('has matching source CSS files for every modular CSS export and dist files when built', () => {
    const distExists = existsSync(resolve(ROOT, 'dist/index.js'));
    for (const [subpath, target] of Object.entries(pkg.exports)) {
      if (typeof target === 'string' && subpath.startsWith('./styles/')) {
        const srcFile = resolve(ROOT, target.replace('./dist/', 'src/'));
        expect(existsSync(srcFile), `missing source CSS for ${subpath}`).toBe(true);
        if (distExists) {
          expect(existsSync(resolve(ROOT, target)), `missing dist CSS for ${subpath}`).toBe(true);
        }
      }
    }
  });
});
