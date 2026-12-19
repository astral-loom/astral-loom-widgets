import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // The SDK's generated XDR definitions and the base helpers that use them
    // form one import cycle (~540 kB minified) that cannot be split further
    // without circular chunks, so the warning limit sits just above it.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // Split the Stellar SDK (XDR + base vs. RPC/Horizon/contract clients) and
        // React into cacheable chunks, instead of one ~890 kB bundle.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/@stellar\/(stellar-sdk\/lib\/esm\/(xdr|base)\/|js-xdr)/.test(id)) return 'stellar-base'
          if (id.includes('@stellar/')) return 'stellar-sdk'
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
          return 'vendor'
        },
      },
    },
  },
})
