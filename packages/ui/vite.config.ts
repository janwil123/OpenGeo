import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The product version lives in the desktop shell's package.json (electron-
// builder names its artifacts with it); expose it to the app so the header
// can show it without a second source of truth.
const { version: appVersion } = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../build/package.json', import.meta.url)), 'utf8'),
) as { version: string }

const APP_VERSION_MODULE = 'virtual:app-version'

/**
 * Serves the app version as `import { APP_VERSION } from 'virtual:app-version'`.
 * A virtual module rather than a `define` replacement: Vite 8 does not apply
 * `define` to client modules in dev, while a plugin's load hook is injected
 * identically in dev and build.
 */
const appVersionPlugin = {
  name: 'app-version',
  resolveId(id: string) {
    if (id === APP_VERSION_MODULE) return '\0app-version'
  },
  load(id: string) {
    if (id === '\0app-version') {
      return `export const APP_VERSION = ${JSON.stringify(appVersion)};`
    }
  },
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react(), appVersionPlugin],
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
  build: {
    // The mathjs vendor chunk (~640 kB minified) legitimately exceeds the
    // default 500 kB limit: mathjs ships as one monolithic namespace object
    // and the parser needs `create(all)`, so it cannot be split further.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      // algebrite (the CAS engine) compiles expressions with a direct
      // `eval()` internally — a known characteristic of the library that we
      // cannot fix from here, and harmless for this app (expressions come
      // from the user's own input). Silence rolldown's informational warning
      // about it; the project source itself never uses `eval`.
      checks: { eval: false },
      output: {
        // Split the large dependencies into their own chunks: they are
        // downloaded in parallel and cached independently of app changes.
        codeSplitting: {
          groups: [
            { name: 'mathjs', test: /node_modules[\\/]mathjs/ },
            { name: 'algebrite', test: /node_modules[\\/]algebrite/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)/ },
          ],
        },
      },
    },
  },
}))