import { copyFile } from 'node:fs/promises';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    hooks: 'src/hooks/index.ts',
  },
  format: ['cjs', 'esm'],
  dts: false,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['react', 'react-dom', '@stellar/stellar-sdk'],
  onSuccess: async () => {
    await copyFile('src/styles/tailwind-preset.css', 'dist/tailwind-preset.css');
  },
});
