import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Listen on all interfaces so the dev server is reachable from outside
    // the container (docker), not just localhost.
    host: true,
  },
  resolve: {
    alias: {
      // Use package sources directly so changes hot-reload in dev.
      kernel: fileURLToPath(new URL('../kernel/src/index.ts', import.meta.url)),
      renderer: fileURLToPath(new URL('../renderer/src/index.ts', import.meta.url)),
    },
  },
})