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

import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Where to find the toolchain. All three environments (the Vite dev
 * middleware, the VPS compile service, the Electron main process) resolve
 * these the same way and call {@link compileTex} — one contract, one
 * implementation:
 *
 *   tectonic --bundle <bundle> construction.tex   →  construction.pdf
 *
 * The bundle is the offline mini-bundle built by scripts/build-tex-bundle.sh
 * (the exact package tree the exporter needs, plus its SHA256SUM manifest),
 * so compilation needs no network.
 */
export interface CompileOptions {
  /** Path to the tectonic binary (pinned; see scripts/get-tectonic.sh). */
  tectonic: string;
  /** Directory of the offline mini-bundle (must contain SHA256SUM). */
  bundle: string;
  /**
   * TeX cache directory (bundles + formats). Passed to tectonic as
   * TECTONIC_CACHE_DIR — its platform-independent cache override (the
   * XDG_CACHE_HOME default is ignored on Windows, where tectonic caches
   * under %LOCALAPPDATA%\TectonicProject\Tectonic otherwise). Point it
   * at a warm directory for fast compiles.
   */
  cacheDir?: string;
  /** Hard timeout in milliseconds; the tectonic process is killed on expiry. Default 30 s. */
  timeoutMs?: number;
  /**
   * Run tectonic inside a bubblewrap sandbox (Linux only). TeX can read and
   * write any file its process can — tectonic's `--untrusted` does not
   * prevent that — so a service that compiles input from strangers must set
   * this. The desktop apps leave it unset: they compile their own export.
   * There is no fallback: when bubblewrap cannot run, the compile fails.
   */
  sandbox?: SandboxOptions;
}

/** See {@link CompileOptions.sandbox}. Requires `cacheDir`. */
export interface SandboxOptions {
  /** Path to the bubblewrap binary. */
  bwrap: string;
  /**
   * Mount the cache writable, so that tectonic can store the LaTeX format
   * it generates on the first run. Only for trusted input: otherwise one
   * request could tamper with the format every later one loads.
   */
  writableCache?: boolean;
}

/** The compile outcome: PDF bytes, or the (truncated) toolchain error. */
export type CompileResult =
  | { ok: true; pdf: Uint8Array }
  | { ok: false; error: string };

/** How much of the toolchain output is kept, and shown in error reports. */
const RAW_OUTPUT_LIMIT = 200_000;
const OUTPUT_LIMIT = 8000;

/**
 * The end of the toolchain output, where the error is, without what every
 * run prints: complaints about the system's font configuration and about
 * the `/dev/null` that the TeX packages open.
 */
function errorReport(output: string): string {
  return output
    .split(/\r?\n/)
    .filter((line) => !/^Fontconfig (warning|error)|\/dev\/null/.test(line))
    .join('\n')
    .trim()
    .slice(-OUTPUT_LIMIT);
}

/** Largest accepted PDF (a construction compiles to a few dozen kB). */
const MAX_PDF_BYTES = 20_000_000;

/**
 * The bubblewrap command line: an empty filesystem holding only the static
 * tectonic binary, the bundle and the cache (read-only) and the work
 * directory; no network, no host processes, no inherited environment.
 */
function sandboxArgs(options: CompileOptions, sandbox: SandboxOptions, work: string): string[] {
  if (options.cacheDir === undefined) {
    throw new Error('the sandbox needs a cache directory');
  }
  return [
    '--unshare-all',
    '--die-with-parent',
    '--new-session',
    '--cap-drop', 'ALL',
    '--clearenv',
    '--setenv', 'HOME', '/work',
    '--setenv', 'TECTONIC_CACHE_DIR', '/cache',
    '--dev', '/dev',
    '--ro-bind', resolve(options.tectonic), '/tectonic',
    '--ro-bind', resolve(options.bundle), '/bundle',
    sandbox.writableCache ? '--bind' : '--ro-bind', resolve(options.cacheDir), '/cache',
    '--bind', work, '/work',
    '--remount-ro', '/',
    '--chdir', '/work',
    '--',
    '/tectonic', '--untrusted', '--bundle', 'file:///bundle', 'construction.tex',
  ];
}

/**
 * Read the compiled PDF. The work directory is writable by the compile, so
 * the output is not trusted: a symlink (which would be followed outside the
 * sandbox), a non-regular file or an oversized one is refused.
 */
async function readPdf(path: string): Promise<Uint8Array> {
  // O_NOFOLLOW/O_NONBLOCK do not exist on Windows (undefined → 0).
  const flags =
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const file = await open(path, flags);
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error('the compiled PDF is not a regular file');
    if (info.size > MAX_PDF_BYTES) throw new Error('the compiled PDF is too large');
    return new Uint8Array(await file.readFile());
  } finally {
    await file.close();
  }
}

/**
 * Compile tkz-euclide LaTeX with tectonic against the local mini-bundle.
 * Runs in a fresh temporary directory and cleans it up afterwards; never
 * throws — toolchain failures (bad syntax, missing package, timeout,
 * missing binary) come back as `{ ok: false, error }`.
 */
export async function compileTex(
  tex: string,
  options: CompileOptions,
): Promise<CompileResult> {
  const { tectonic, cacheDir, sandbox, timeoutMs = 30_000 } = options;
  let work: string;
  try {
    work = await mkdtemp(join(tmpdir(), 'opengeo-tex-'));
  } catch (err) {
    return { ok: false, error: `cannot create a work directory: ${message(err)}` };
  }
  try {
    const texFile = join(work, 'construction.tex');
    await writeFile(texFile, tex, 'utf8');

    const env = { ...process.env };
    if (cacheDir !== undefined) {
      // TECTONIC_CACHE_DIR is tectonic's platform-independent cache
      // override; XDG_CACHE_HOME is kept as a fallback for tectonic
      // versions without the override (it is ignored on Windows).
      env.TECTONIC_CACHE_DIR = cacheDir;
      env.XDG_CACHE_HOME = cacheDir;
    }

    const run = await new Promise<{ code: number | null; output: string }>(
      (resolve_) => {
        let output = '';
        let settled = false;
        // tectonic parses --bundle as a URL first: a Windows drive-letter
        // path like C:\... is taken for scheme "c:" and rejected as an
        // invalid bundle without ever touching the filesystem (verified
        // against tectonic 0.17.0's detect_bundle). A file:// URL is
        // unambiguous on every platform — tectonic's to_file_path()
        // turns it back into a native path, drive letter included.
        const bundleArg = pathToFileURL(resolve(options.bundle)).href;
        const command = sandbox ? sandbox.bwrap : tectonic;
        const args = sandbox
          ? sandboxArgs(options, sandbox, work)
          : ['--bundle', bundleArg, 'construction.tex'];
        const child = spawn(command, args, {
          cwd: work,
          env: sandbox ? {} : env,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const timer = setTimeout(() => {
          if (!settled) {
            child.kill('SIGKILL');
          }
        }, timeoutMs);
        const collect = (chunk: Buffer) => {
          // The error is at the end; a runaway log must not fill the memory.
          output = (output + chunk.toString('utf8')).slice(-RAW_OUTPUT_LIMIT);
        };
        child.stdout.on('data', collect);
        child.stderr.on('data', collect);
        child.on('error', (err) => {
          // ENOENT (missing binary), EACCES, …
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve_({ code: null, output: `cannot run ${command}: ${message(err)}` });
          }
        });
        child.on('close', (code) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve_({ code, output });
          }
        });
      },
    );

    if (run.code !== 0) {
      const reason =
        run.code === null
          ? run.output.trim() || `tectonic was killed after ${timeoutMs} ms`
          : `tectonic exited with code ${run.code}`;
      return { ok: false, error: `${reason}\n${errorReport(run.output)}`.trim() };
    }

    return { ok: true, pdf: await readPdf(join(work, 'construction.pdf')) };
  } catch (err) {
    return { ok: false, error: message(err) };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}