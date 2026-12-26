import { copyFile, mkdir } from 'node:fs/promises';
import { defineConfig } from 'tsup';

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
    await copyFile('src/styles/theme.css', 'dist/styles/theme.css');
  },
});
