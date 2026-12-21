import { copyFile, mkdir } from 'node:fs/promises';
import { defineConfig } from 'tsup';

const MODULAR_CSS_FILES = [
  'theme.css',
  'BalanceCard.css',
  'TransactionHistory.css',
  'QRPaymentRequest.css',
  'AssetBadge.css',
  'SorobanContractUI.css',
];

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: false,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['react', 'react-dom', '@stellar/stellar-sdk'],
  onSuccess: async () => {
    await copyFile('src/styles/tailwind-preset.css', 'dist/tailwind-preset.css');
    await mkdir('dist/styles', { recursive: true });
    await Promise.all(
      MODULAR_CSS_FILES.map((file) => copyFile(`src/styles/${file}`, `dist/styles/${file}`)),
    );
  },
});
