// SPDX-License-Identifier: GPL-3.0-or-later (see ../LICENSE)
//
// Verifies the compile sandbox with the real toolchain (Linux; needs
// bubblewrap and .tools/): hostile TeX must not read or write anything
// outside its work directory, nor tamper with the format cache. Each
// attack also runs without the sandbox and must succeed there, so that a
// broken probe cannot pass for a working sandbox.
//
//   npm run build --workspace=compile && node scripts/verify-sandbox.mjs

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileTex } from '../packages/compile/dist/index.js';

const tools = fileURLToPath(new URL('../.tools/', import.meta.url));
const bwrap = process.env.OPENGEO_BWRAP ?? '/usr/bin/bwrap';
// In the home directory, not /tmp: a sandbox that merely replaced /tmp
// would otherwise look isolated.
const dir = mkdtempSync(join(homedir(), '.opengeo-sandbox-test-'));
const secret = join(dir, 'secret.txt');
const target = join(dir, 'target.txt');
const cacheDir = mkdtempSync(join(dir, 'cache-'));
const base = { tectonic: join(tools, 'tectonic'), bundle: join(tools, 'bundle'), cacheDir };
const doc = (body) => `\\documentclass{standalone}\\begin{document}${body} x\\end{document}\n`;

let failures = 0;
function check(name, passed, detail = '') {
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}`);
  if (!passed) {
    failures += 1;
    if (detail) console.log(detail);
  }
}

// Fails the compile when the file cannot be opened.
const read = doc(`\\newread\\f\\openin\\f=${secret} \\ifeof\\f\\errmessage{unreadable}\\fi`);
const write = (path) =>
  doc(`\\newwrite\\w\\immediate\\openout\\w=${path} \\immediate\\write\\w{pwned}\\immediate\\closeout\\w`);

try {
  writeFileSync(secret, 'secret\n');
  const sandboxed = { ...base, sandbox: { bwrap } };

  const warm = await compileTex(doc('\\relax '), {
    ...base,
    timeoutMs: 120_000,
    sandbox: { bwrap, writableCache: true },
  });
  check('a trusted compile works and fills the cache', warm.ok, warm.error);

  const tkz = await compileTex(
    '\\documentclass{standalone}\\usepackage{tkz-euclide}\\begin{document}\\begin{tikzpicture}' +
      '\\tkzDefPoint(0,0){A}\\tkzDefPoint(1,1){B}\\tkzDrawSegment(A,B)\\tkzLabelPoints(A,B)' +
      '\\end{tikzpicture}\\end{document}',
    sandboxed,
  );
  check('a drawing compiles with the read-only cache', tkz.ok, tkz.error);

  check('control: unsandboxed TeX reads the file', (await compileTex(read, base)).ok);
  const readResult = await compileTex(read, sandboxed);
  check(
    'sandboxed TeX cannot read it',
    !readResult.ok && readResult.error.includes('unreadable'),
    readResult.error,
  );

  writeFileSync(target, 'original\n');
  await compileTex(write(target), base);
  check('control: unsandboxed TeX overwrites a file', readFileSync(target, 'utf8') === 'pwned\n');
  writeFileSync(target, 'original\n');
  await compileTex(write(target), sandboxed);
  check('sandboxed TeX cannot overwrite it', readFileSync(target, 'utf8') === 'original\n');

  const before = readdirSync(cacheDir, { recursive: true }).join('\n');
  await compileTex(write('/cache/planted.txt'), sandboxed);
  check(
    'sandboxed TeX cannot write to the cache',
    readdirSync(cacheDir, { recursive: true }).join('\n') === before,
  );
  await compileTex(write('/bundle/planted.txt'), sandboxed);
  check('sandboxed TeX cannot write to the bundle', !existsSync(join(base.bundle, 'planted.txt')));

  const start = Date.now();
  const loop = await compileTex(doc('\\loop\\iftrue\\repeat '), { ...sandboxed, timeoutMs: 3000 });
  check('an endless loop is killed at the timeout', !loop.ok && Date.now() - start < 6000, loop.error);

  const missing = await compileTex(doc(''), { ...base, sandbox: { bwrap: '/nonexistent/bwrap' } });
  check('without bubblewrap the compile fails instead of running unsandboxed', !missing.ok);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('OK: the compile sandbox holds');
