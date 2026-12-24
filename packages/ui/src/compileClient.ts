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

/**
 * The tkz-euclide compile endpoint, with the transport chosen by
 * environment — the pane never cares which one answered:
 *
 * - **Electron**: the preload bridge (`window.opengeo.compile`) — the
 *   main process runs tectonic directly via IPC.
 * - **Web**: `POST /api/compile` with the .tex source as the body —
 *   the Vite dev middleware in development, the compile service behind
 *   Caddy (deploy/compile-service.mjs) in production. Same protocol.
 */

export type CompileOutcome =
  | { ok: true; pdf: Uint8Array }
  | { ok: false; error: string };

interface OpenGeoBridge {
  compile?: (tex: string) => Promise<{
    ok: boolean;
    pdf?: Uint8Array;
    error?: string;
  }>;
}

export async function compileTex(source: string): Promise<CompileOutcome> {
  const bridge = (globalThis as { opengeo?: OpenGeoBridge }).opengeo;
  if (bridge?.compile !== undefined) {
    try {
      const result = await bridge.compile(source);
      return result.ok && result.pdf !== undefined
        ? { ok: true, pdf: result.pdf }
        : { ok: false, error: result.error ?? 'compilation failed' };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }
  try {
    const response = await fetch('/api/compile', {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: source,
    });
    if (!response.ok) {
      const text = await response.text();
      return {
        ok: false,
        error: text || `compilation failed (HTTP ${response.status})`,
      };
    }
    return { ok: true, pdf: new Uint8Array(await response.arrayBuffer()) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}