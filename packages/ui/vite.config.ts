import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { defineConfig, type Connect, type PreviewServer, type ViteDevServer } from 'vite'
import { compileTex } from '../compile/src/core.js'

// The product version lives in the desktop shell's package.json (electron-
// builder names its artifacts with it); expose it to the app so the header
// can show it without a second source of truth.
const { version: appVersion } = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../build/package.json', import.meta.url)), 'utf8'),
) as { version: string }

// Repository root (this file lives in packages/ui/).
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))

// The tkz-euclide toolchain (gitignored .tools/, see scripts/get-tectonic.sh
// and scripts/build-tex-bundle.sh). Production uses the compile service
// behind Caddy instead (deploy/compile-service.mjs) — same protocol.
const TECTONIC = join(REPO_ROOT, '.tools', process.platform === 'win32' ? 'tectonic.exe' : 'tectonic')
const TEX_BUNDLE = join(REPO_ROOT, '.tools', 'bundle')
const TEX_CACHE = join(REPO_ROOT, '.tools', 'cache')

/** Largest accepted compile payload (the exporter emits far less). */
const MAX_TEX_BYTES = 1_000_000

/**
 * The compile endpoint: `POST /api/compile` with the .tex source as the
 * body returns the compiled PDF, or a 500 with the toolchain error as
 * plain text. Shared by the dev and preview servers; the UI client
 * (src/compileClient.ts) talks the same protocol to the production
 * compile service behind Caddy.
 */
async function handleCompileRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_TEX_BYTES) {
      res.statusCode = 413
      res.end('payload too large')
      return
    }
    chunks.push(chunk as Buffer)
  }
  const result = await compileTex(Buffer.concat(chunks).toString('utf8'), {
    tectonic: TECTONIC,
    bundle: TEX_BUNDLE,
    cacheDir: TEX_CACHE,
  })
  if (!result.ok) {
    res.statusCode = 500
    res.setHeader('content-type', 'text/plain; charset=utf-8')
    res.end(result.error)
    return
  }
  res.statusCode = 200
  res.setHeader('content-type', 'application/pdf')
  res.end(Buffer.from(result.pdf))
}

/** True unless the browser says the request comes from another origin. */
function isSameOrigin(req: IncomingMessage): boolean {
  const { origin, host } = req.headers
  if (origin === undefined) return true // not a browser fetch (e.g. curl)
  return URL.canParse(origin) && new URL(origin).host === host
}

/** Mounts the compile endpoint on a Vite server's middleware stack. */
function mountCompileMiddleware(server: { middlewares: Connect.Server }): void {
  server.middlewares.use('/api/compile', (req, res) => {
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.setHeader('content-type', 'text/plain; charset=utf-8')
      res.end('method not allowed')
      return
    }
    // TeX can read and write files, and this endpoint runs as the
    // developer: refuse requests that another website makes the browser
    // send here (a text/plain POST needs no CORS preflight).
    if (!isSameOrigin(req)) {
      res.statusCode = 403
      res.setHeader('content-type', 'text/plain; charset=utf-8')
      res.end('cross-origin request refused')
      return
    }
    void handleCompileRequest(req, res).catch((err: unknown) => {
      res.statusCode = 500
      res.end(err instanceof Error ? err.message : String(err))
    })
  })
}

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
  plugins: [
    react(),
    appVersionPlugin,
    {
      name: 'compile-middleware',
      configureServer(server: ViteDevServer) {
        mountCompileMiddleware(server)
      },
      configurePreviewServer(server: PreviewServer) {
        mountCompileMiddleware(server)
      },
    },
  ],
  // Relative asset paths so the production build can be loaded from file://
  // inside the Electron shell (see build/src/main.ts).
  base: command === 'build' ? './' : '/',
  server: {
    // Localhost only: the compile endpoint runs TeX — which can read and
    // write files — as the current user, so it must not be reachable from
    // the network. Inside a container, set OPENGEO_DEV_HOST=0.0.0.0 and
    // publish the port on the host's loopback only.
    host: process.env.OPENGEO_DEV_HOST ?? '127.0.0.1',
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
            { name: 'pdfjs', test: /node_modules[\\/]pdfjs-dist/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)/ },
          ],
        },
      },
    },
  },
}))