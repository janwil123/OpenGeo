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
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
}

/** The compile outcome: PDF bytes, or the (truncated) toolchain error. */
export type CompileResult =
  | { ok: true; pdf: Uint8Array }
  | { ok: false; error: string };

/** How much of the toolchain output is kept for error reports. */
const OUTPUT_LIMIT = 8000;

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
  const { tectonic, bundle, cacheDir, timeoutMs = 30_000 } = options;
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
        const child = spawn(
          tectonic,
          ['--bundle', bundleArg, 'construction.tex'],
          { cwd: work, env },
        );
        const timer = setTimeout(() => {
          if (!settled) {
            child.kill('SIGKILL');
          }
        }, timeoutMs);
        const collect = (chunk: Buffer) => {
          if (output.length < OUTPUT_LIMIT) output += chunk.toString('utf8');
        };
        child.stdout.on('data', collect);
        child.stderr.on('data', collect);
        child.on('error', (err) => {
          // ENOENT (missing binary), EACCES, …
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve_({ code: null, output: `cannot run ${tectonic}: ${message(err)}` });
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
      return { ok: false, error: `${reason}\n${run.output.trim()}`.trim() };
    }

    const pdf = await readFile(join(work, 'construction.pdf'));
    return { ok: true, pdf: new Uint8Array(pdf) };
  } catch (err) {
    return { ok: false, error: message(err) };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}