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

// Development orchestrator: compiles the Electron main process, starts the
// Vite dev server for the UI, and launches Electron against it. UI changes
// hot-reload; changes to the main process require restarting this script.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const buildDir = fileURLToPath(new URL('..', import.meta.url)); // build/
const repoRoot = fileURLToPath(new URL('../..', import.meta.url)); // repo root
const port = Number(process.env.OPENGEO_DEV_PORT ?? 5173);
const isWindows = process.platform === 'win32';

/** Spawn an npm task from the repository root, inheriting stdio. */
function spawnTask(command, args) {
  return spawn(command, args, {
    cwd: repoRoot,
    shell: isWindows, // npm is npm.cmd on Windows
    stdio: 'inherit',
  });
}

/** Poll the dev server until it answers (or the timeout expires). */
async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.status < 500) return;
    } catch {
      // Server not up yet.
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for the dev server at ${url}`);
}

// 1. Compile the Electron main process (TypeScript -> build/dist).
const tsc = spawnTask('npm', ['run', 'build', '--workspace=desktop']);
const tscCode = await new Promise((resolve) => tsc.on('exit', resolve));
if (tscCode !== 0) process.exit(tscCode ?? 1);

// 2. Start the Vite dev server for the UI.
const vite = spawnTask('npm', [
  'run',
  'dev',
  '--workspace=ui',
  '--',
  '--port',
  String(port),
  '--strictPort',
]);

try {
  await waitForServer(`http://127.0.0.1:${port}`);
} catch (error) {
  vite.kill();
  throw error;
}

// 3. Launch Electron against the dev server.
const require = createRequire(import.meta.url);
const electronPath = require('electron'); // Path to the Electron binary.

const electronArgs = [buildDir];
if (typeof process.getuid === 'function' && process.getuid() === 0) {
  // The Chromium sandbox cannot run as root (e.g. inside containers).
  electronArgs.push('--no-sandbox');
}

const devServerUrl = `http://127.0.0.1:${port}`;
const electron = spawn(electronPath, electronArgs, {
  cwd: buildDir,
  env: { ...process.env, VITE_DEV_SERVER_URL: devServerUrl },
  stdio: 'inherit',
});

// Shut everything down as soon as either half exits.
const shutdown = (child, code) => {
  if (!child.killed) child.kill();
  process.exit(code ?? 0);
};
electron.on('exit', (code) => shutdown(vite, code));
vite.on('exit', (code) => shutdown(electron, code));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    electron.kill();
    vite.kill();
  });
}