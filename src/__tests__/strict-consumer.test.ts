import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');
const TSC_JS = resolve(REPO_ROOT, 'node_modules/typescript/bin/tsc');

describe('Strict TypeScript consumer compatibility (#170)', () => {
  it('enables noUncheckedIndexedAccess and exactOptionalPropertyTypes in tsconfig.json', () => {
    const tsconfig = JSON.parse(readFileSync(resolve(REPO_ROOT, 'tsconfig.json'), 'utf8')) as {
      compilerOptions?: Record<string, unknown>;
    };

    expect(tsconfig.compilerOptions?.['strict']).toBe(true);
    expect(tsconfig.compilerOptions?.['noUncheckedIndexedAccess']).toBe(true);
    expect(tsconfig.compilerOptions?.['exactOptionalPropertyTypes']).toBe(true);
  });

  it('emitted .d.ts declarations compile cleanly under strict consumer flags', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'astral-loom-strict-'));
    const declOutDir = join(tempDir, 'types');

    try {
      // Emit fresh declarations into a temporary directory so this test passes even before `npm run build`
      execFileSync(
        process.execPath,
        [
          TSC_JS,
          '-p',
          resolve(REPO_ROOT, 'tsconfig.json'),
          '--emitDeclarationOnly',
          '--outDir',
          declOutDir,
        ],
        { cwd: REPO_ROOT, stdio: 'pipe' },
      );

      const consumerFile = join(tempDir, 'consumer.tsx');
      const consumerTsconfig = join(tempDir, 'tsconfig.json');
      const typesIndexImport = join(declOutDir, 'index').replace(/\\/g, '/');

      writeFileSync(
        consumerFile,
        `import React from 'react';
import {
  AssetBadge,
  BalanceCard,
  QRPaymentRequest,
  SorobanContractUI,
  TransactionHistory,
  NETWORK_PRESETS,
  SIMULATION_SOURCE_ACCOUNT,
  type NetworkName,
} from '${typesIndexImport}';

export function StrictConsumer(): React.ReactElement {
  const network: NetworkName = 'testnet';
  const preset = NETWORK_PRESETS[network];
  return (
    <div>
      <AssetBadge assetCode="XLM" />
      <BalanceCard publicKey={SIMULATION_SOURCE_ACCOUNT} network={network} horizonUrl={preset.horizonUrl} />
      <QRPaymentRequest destination={SIMULATION_SOURCE_ACCOUNT} amount="10" />
      <SorobanContractUI contractId="CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4" network={network} />
      <TransactionHistory publicKey={SIMULATION_SOURCE_ACCOUNT} limit={5} />
    </div>
  );
}
`,
      );

      writeFileSync(
        consumerTsconfig,
        JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2022',
              module: 'ESNext',
              moduleResolution: 'bundler',
              jsx: 'react-jsx',
              strict: true,
              noUncheckedIndexedAccess: true,
              exactOptionalPropertyTypes: true,
              skipLibCheck: true,
              noEmit: true,
              typeRoots: [resolve(REPO_ROOT, 'node_modules/@types')],
              paths: {
                react: [resolve(REPO_ROOT, 'node_modules/@types/react/index.d.ts')],
                'react/jsx-runtime': [
                  resolve(REPO_ROOT, 'node_modules/@types/react/jsx-runtime.d.ts'),
                ],
                '@stellar/stellar-sdk': [resolve(REPO_ROOT, 'node_modules/@stellar/stellar-sdk')],
              },
            },
            include: [consumerFile],
          },
          null,
          2,
        ),
      );

      const output = execFileSync(process.execPath, [TSC_JS, '-p', consumerTsconfig], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        stdio: 'pipe',
      });

      expect(output).toBe('');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }, 120_000);
});
