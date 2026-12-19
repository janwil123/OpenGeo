import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // Relative asset paths so the production build can be loaded from file://
  // inside the Electron shell (see build/src/main.ts).
  base: command === 'build' ? './' : '/',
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
}))