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
  // No bridge. Inside a packaged Electron app the page origin is file://,
  // where a relative fetch can never work — the preload simply did not
  // load (check the DevTools console for a preload error). Say so instead
  // of letting fetch fail with a bare "Failed to fetch".
  if (globalThis.location?.protocol === 'file:') {
    return {
      ok: false,
      error:
        'no compile bridge (window.opengeo is missing) — the Electron preload did not load; open DevTools (Ctrl+Shift+I) and check the console',
    };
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
    // The compile endpoint answers with a PDF. Anything else (e.g. the
    // SPA's index.html when the compile service is not deployed and
    // Caddy fell through to the static fallback) is a setup problem,
    // not a rendering one — say so instead of letting pdf.js choke.
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/pdf')) {
      return {
        ok: false,
        error: `the compile endpoint did not return a PDF (content-type: ${contentType || 'unknown'}) — is the compile service deployed and proxied? (see deploy/README.md)`,
      };
    }
    return { ok: true, pdf: new Uint8Array(await response.arrayBuffer()) };
  } catch (err) {
    return {
      ok: false,
      error: `${errorMessage(err)} (while fetching ${globalThis.location?.origin}/api/compile)`,
    };
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}