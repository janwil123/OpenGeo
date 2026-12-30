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
//                                              or 429/503 when over a limit
//   GET  /health                                 → 200
//
// Caddy proxies /api/compile* here (deploy/Caddyfile.snippet); the UI's
// compileClient.ts (packages/ui/src) talks to it exactly like it talks to
// the dev middleware. The compilation itself is packages/compile's
// compileTex() — the same code the Electron shell runs in-process.
//
// The input comes from strangers, and TeX can read and write files: every
// compile runs in a bubblewrap sandbox. The service refuses to start when
// the sandbox does not work here; there is deliberately no way to turn it
// off. scripts/verify-sandbox.mjs tests the isolation.
//
// Configuration (environment; defaults suit a repo checkout):
//   OPENGEO_COMPILE_HOST    bind address          (default 127.0.0.1)
//   OPENGEO_COMPILE_PORT    port                  (default 8799)
//   OPENGEO_TECTONIC        tectonic binary       (default ../.tools/tectonic)
//   OPENGEO_BUNDLE          mini-bundle directory (default ../.tools/bundle)
//   OPENGEO_CACHE_DIR       TeX format cache      (default ../.tools/service-cache)
//   OPENGEO_BWRAP           bubblewrap binary     (default /usr/bin/bwrap)
//   OPENGEO_COMPILE_CORE    compile core entry    (default ../packages/compile/dist/index.js)
//   OPENGEO_COMPILE_CONCURRENCY  max parallel compiles (default 2)
//   OPENGEO_COMPILE_QUEUE   max waiting compiles  (default 16)
//   OPENGEO_COMPILE_RATE    max requests per client and minute (default 60)
//   OPENGEO_COMPILE_TIMEOUT_MS   per compile      (default 20000)

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { isIPv6 } from 'node:net';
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
  fileURLToPath(new URL('../.tools/service-cache', import.meta.url));
const bwrap = process.env.OPENGEO_BWRAP ?? '/usr/bin/bwrap';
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

/** A positive integer from the environment (a typo must not lift a limit). */
function limit(name, fallback) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1) {
    console.error(`error: ${name} must be a positive integer`);
    process.exit(1);
  }
  return value;
}

const MAX_CONCURRENT = limit('OPENGEO_COMPILE_CONCURRENCY', 2);
const MAX_QUEUED = limit('OPENGEO_COMPILE_QUEUE', 16);
const MAX_PER_MINUTE = limit('OPENGEO_COMPILE_RATE', 60);
const TIMEOUT_MS = limit('OPENGEO_COMPILE_TIMEOUT_MS', 20_000);

function httpError(statusCode, text) {
  return Object.assign(new Error(text), { statusCode });
}

// A small concurrency limit: each compile is a tectonic process, and the
// VPS should not be swamped by a burst of pane updates. Beyond a short
// queue, requests are refused instead of piling up.
let active = 0;
const queue = [];

function runLimited(task) {
  return new Promise((resolve, reject) => {
    if (active >= MAX_CONCURRENT && queue.length >= MAX_QUEUED) {
      reject(httpError(503, 'the compile service is busy — try again shortly'));
      return;
    }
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

// Requests per client in the current minute (a fixed window).
const requestCounts = new Map();
setInterval(() => requestCounts.clear(), 60_000).unref();

/**
 * The client a request is counted against. The service only listens on
 * loopback, so the peer is Caddy, which appends the address it saw to
 * X-Forwarded-For: the last entry is the one a client cannot forge. An
 * IPv6 client usually owns a whole /64, so that is what counts.
 */
function clientKey(req) {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim();
  const address = forwarded || (req.socket.remoteAddress ?? 'unknown');
  if (!isIPv6(address) || address.includes('.')) return address;
  const [head, tail] = address.split('::');
  const groups = head.split(':').filter(Boolean);
  if (tail !== undefined) {
    const rest = tail.split(':').filter(Boolean);
    while (groups.length + rest.length < 8) groups.push('0');
    groups.push(...rest);
  }
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':');
}

function overRateLimit(req) {
  const key = clientKey(req);
  const count = (requestCounts.get(key) ?? 0) + 1;
  requestCounts.set(key, count);
  return count > MAX_PER_MINUTE;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw httpError(413, 'payload too large');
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

  if (overRateLimit(req)) {
    res.writeHead(429, { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' });
    res.end('too many compile requests — wait a minute\n');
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
    const result = await runLimited(async () => {
      // The client left while this request was waiting: skip the work.
      if (res.destroyed) return { ok: false, error: 'client disconnected' };
      return compileTex(tex, {
        tectonic: tectonicPath,
        bundle: bundlePath,
        cacheDir,
        timeoutMs: TIMEOUT_MS,
        sandbox: { bwrap },
      });
    });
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
    // A full queue (503), or something unexpected (compileTex never
    // throws) — never leave a request hanging.
    if (!res.headersSent) {
      res.writeHead(err?.statusCode ?? 500, { 'content-type': 'text/plain; charset=utf-8' });
    }
    res.end(err instanceof Error ? err.message : String(err));
  });
});

// Slow uploads must not hold connections open.
server.headersTimeout = 10_000;
server.requestTimeout = 15_000;

await mkdir(cacheDir, { recursive: true });

// Compile a trusted document first. It proves that the sandbox works on
// this machine, and generates the LaTeX format: requests only ever see the
// cache read-only, so they could not store it themselves.
const warmup = await compileTex(
  '\\documentclass{standalone}\n\\usepackage{tkz-euclide}\n\\begin{document}x\\end{document}\n',
  {
    tectonic: tectonicPath,
    bundle: bundlePath,
    cacheDir,
    timeoutMs: 120_000,
    sandbox: { bwrap, writableCache: true },
  },
);
if (!warmup.ok) {
  console.error(`error: the sandboxed test compile failed:\n${warmup.error}`);
  console.error(`is bubblewrap installed (${bwrap}) and allowed to create user namespaces?`);
  console.error('see "Troubleshooting the sandbox" in deploy/README.md');
  process.exit(1);
}

server.listen(PORT, HOST, () => {
  console.log(`opengeo compile service listening on http://${HOST}:${PORT}`);
  console.log(`  tectonic: ${tectonicPath}`);
  console.log(`  bundle:   ${bundlePath}`);
  console.log(`  cache:    ${cacheDir}`);
  console.log(`  sandbox:  ${bwrap}`);
});