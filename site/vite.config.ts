import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    include: ['src/**/__tests__/**/*.test.tsx'],
    setupFiles: ['./src/test-setup.ts'],
  },
})
