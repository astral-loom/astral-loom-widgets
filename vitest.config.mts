import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['src/test-utils/setup.ts'],
    environment: 'happy-dom',
    include: ['src/**/*.test.tsx', 'src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
              include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/__tests__/**', 'src/test-utils/**', 'src/**/*.test.{ts,tsx}', 'src/**/*.d.ts', 'src/embed/generateSnippet.ts'],
      thresholds: {
        statements: 90,
        lines: 90,
        functions: 90,
        branches: 85,
      },
    },
  },
});
