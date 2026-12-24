/*
 * OpenGeo — Open dynamic geometry application
 * Copyright (C) 2026 Jan Willemson
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

// The tkz-euclide compile service: the production counterpart of the Vite
// dev middleware (packages/ui/vite.config.ts). Same protocol, same core:
//
//   POST /api/compile   body: the .tex source   → 200 application/pdf
//                                              or 500 text/plain (log)
//   GET  /health                                 → 200
//
// Caddy proxies /api/compile* here (deploy/Caddyfile.snippet); the UI's
// compileClient.ts (packages/ui/src) talks to it exactly like it talks to
// the dev middleware. The compilation itself is packages/compile's
// compileTex() — the same code the Electron shell runs in-process.
//
// Configuration (environment; defaults suit a repo checkout):
//   OPENGEO_COMPILE_HOST    bind address          (default 127.0.0.1)
//   OPENGEO_COMPILE_PORT    port                  (default 8799)
//   OPENGEO_TECTONIC        tectonic binary       (default ../.tools/tectonic)
//   OPENGEO_BUNDLE          mini-bundle directory (default ../.tools/bundle)
//   OPENGEO_CACHE_DIR       TeX format cache      (default ../.tools/cache, if present)
//   OPENGEO_COMPILE_CORE    compile core entry    (default ../packages/compile/dist/index.js)
//   OPENGEO_COMPILE_CONCURRENCY  max parallel compiles (default 4)

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const HOST = process.env.OPENGEO_COMPILE_HOST ?? '127.0.0.1';
const PORT = Number(process.env.OPENGEO_COMPILE_PORT ?? 8799);
const MAX_BODY_BYTES = 1_000_000;

const tectonicPath = fileURLToPath(
  process.env.OPENGEO_TECTONIC
    ? new URL(process.env.OPENGEO_TECTONIC, 'file://' + process.cwd() + '/')
    : new URL('../.tools/tectonic', import.meta.url),
);
const bundlePath = fileURLToPath(
  process.env.OPENGEO_BUNDLE
    ? new URL(process.env.OPENGEO_BUNDLE, 'file://' + process.cwd() + '/')
    : new URL('../.tools/bundle', import.meta.url),
);
const cacheDir =
  process.env.OPENGEO_CACHE_DIR ??
  (existsSync(fileURLToPath(new URL('../.tools/cache', import.meta.url)))
    ? fileURLToPath(new URL('../.tools/cache', import.meta.url))
    : undefined);
const coreUrl = process.env.OPENGEO_COMPILE_CORE
  ? new URL(process.env.OPENGEO_COMPILE_CORE, 'file://' + process.cwd() + '/')
  : new URL('../packages/compile/dist/index.js', import.meta.url);

// Fail fast with a clear message when the toolchain is not installed —
// a silent 500 on every request would be much harder to diagnose.
if (!existsSync(tectonicPath)) {
  console.error(`error: tectonic binary not found at ${tectonicPath}`);
  console.error('install it with scripts/get-tectonic.sh (or set OPENGEO_TECTONIC)');
  process.exit(1);
}
if (!existsSync(`${bundlePath}/SHA256SUM`)) {
  console.error(`error: mini-bundle not found at ${bundlePath}`);
  console.error('build it with scripts/build-tex-bundle.sh (or set OPENGEO_BUNDLE)');
  process.exit(1);
}

const { compileTex } = await import(coreUrl);

// A small concurrency limit: each compile is a tectonic process, and the
// VPS should not be swamped by a burst of pane updates.
const MAX_CONCURRENT = Number(process.env.OPENGEO_COMPILE_CONCURRENCY ?? 4);
let active = 0;
const queue = [];

function runLimited(task) {
  return new Promise((resolve, reject) => {
    queue.push({ task, resolve, reject });
    pump();
  });
}

function pump() {
  while (active < MAX_CONCURRENT && queue.length > 0) {
    const { task, resolve, reject } = queue.shift();
    active += 1;
    task()
      .then(resolve, reject)
      .finally(() => {
        active -= 1;
        pump();
      });
  }
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw Object.assign(new Error('payload too large'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('opengeo compile service ok\n');
    return;
  }

  if (req.method !== 'POST' || (url.pathname !== '/api/compile' && url.pathname !== '/compile')) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found\n');
    return;
  }

  void (async () => {
    let tex;
    try {
      tex = await readBody(req);
    } catch (err) {
      res.writeHead(err.statusCode ?? 500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(err.message ?? String(err));
      return;
    }
    const result = await runLimited(() =>
      compileTex(tex, {
        tectonic: tectonicPath,
        bundle: bundlePath,
        ...(cacheDir !== undefined ? { cacheDir } : {}),
      }),
    );
    // Request logging: the journal is the first place to look when a
    // compile misbehaves (the pane only shows a truncated error).
    if (result.ok) {
      console.log(`compile ok: ${tex.length} bytes tex -> ${result.pdf.length} bytes pdf`);
    } else {
      console.log(`compile failed: ${tex.length} bytes tex\n${result.error}`);
    }
    if (result.ok) {
      res.writeHead(200, { 'content-type': 'application/pdf' });
      res.end(Buffer.from(result.pdf));
    } else {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(result.error);
    }
  })().catch((err) => {
    // Should not happen (compileTex never throws), but never leave a
    // request hanging.
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    }
    res.end(err instanceof Error ? err.message : String(err));
  });
});

// The cache directory may not exist yet (a fresh deploy); tectonic wants
// to create it itself, but a missing parent would break that.
if (cacheDir !== undefined) {
  await mkdir(cacheDir, { recursive: true });
}

server.listen(PORT, HOST, () => {
  console.log(`opengeo compile service listening on http://${HOST}:${PORT}`);
  console.log(`  tectonic: ${tectonicPath}`);
  console.log(`  bundle:   ${bundlePath}`);
  if (cacheDir !== undefined) console.log(`  cache:    ${cacheDir}`);
});