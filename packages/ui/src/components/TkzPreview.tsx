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

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { toTkzEuclid } from 'renderer';
import { compileTex } from '../compileClient';
import { downloadTextFile } from '../download';
import { getKernelVersion, kernel, subscribeKernel } from '../kernelStore';
import { settingsStore } from '../settingsStore';
import { PdfPreview } from './PdfPreview';

/** How many compiled results are kept around (source → PDF). */
const CACHE_LIMIT = 4;

/**
 * The tkz-euclide pane: the compiled preview of the current construction
 * (tkz-euclide LaTeX exported by the renderer, compiled with tectonic —
 * see packages/compile and the compile endpoint in compileClient.ts),
 * plus the generated source. The export is recomputed, debounced, whenever
 * the kernel changes; the compile follows it, with a small cache so that
 * switching views or undoing an edit does not recompile.
 *
 * The pane is collapsible like the algebra sidebar; while collapsed only
 * the toggle button remains (and no compilation happens).
 */
export function TkzPreview({
  viewportScaleRef,
}: {
  /**
   * The canvas viewport scale (px per world unit), kept in a ref by App.
   * Read when the export is recomputed, to convert dragged-label offsets
   * from screen pixels into world-faithful pt offsets at the current zoom.
   */
  viewportScaleRef: { current: number };
}) {
  const [open, setOpen] = useState(true);
  const [view, setView] = useState<'preview' | 'source'>('preview');
  const version = useSyncExternalStore(subscribeKernel, getKernelVersion);
  const settings = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSettings);
  const exportSource = () =>
    toTkzEuclid(kernel.listObjects(), {
      viewportScale: viewportScaleRef.current,
      measurementPrecision: settings.displayPrecision,
      rightAngleStyle: settings.rightAngleStyle,
    });

  // Recompute the export with a short debounce so that dragging or typing
  // does not run the exporter on every frame; the pane settles ~250 ms
  // after the last change. The current viewport scale is read at recompute
  // time, so dragged-label offsets are world-faithful at the zoom the user
  // is working at.
  const [source, setSource] = useState(exportSource);
  useEffect(() => {
    const timer = setTimeout(() => setSource(exportSource()), 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, settings]);

  // Compilation state, with a small source → PDF cache.
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cacheRef = useRef(new Map<string, Uint8Array>());
  // Guards against out-of-order results when edits come faster than
  // compiles finish.
  const requestRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    const cached = cacheRef.current.get(source);
    if (cached !== undefined) {
      setPdf(cached);
      setError(null);
      setCompiling(false);
      return;
    }
    const request = ++requestRef.current;
    setCompiling(true);
    void compileTex(source).then((result) => {
      if (request !== requestRef.current) return; // superseded
      setCompiling(false);
      if (result.ok) {
        if (cacheRef.current.size >= CACHE_LIMIT) {
          const oldest = cacheRef.current.keys().next().value;
          if (oldest !== undefined) cacheRef.current.delete(oldest);
        }
        cacheRef.current.set(source, result.pdf);
        setPdf(result.pdf);
        setError(null);
      } else {
        setPdf(null);
        setError(result.error);
      }
    });
  }, [source, open]);

  const handleSave = () => {
    downloadTextFile('construction.tex', source);
  };

  return (
    <aside className={`tkz-pane${open ? '' : ' collapsed'}`}>
      <div className="tkz-header">
        {open && <h2 className="sidebar-title">tkz-euclide</h2>}
        {open && (
          <div className="tkz-actions">
            <button
              type="button"
              className="tkz-toggle"
              onClick={() => setView((value) => (value === 'preview' ? 'source' : 'preview'))}
              title={
                view === 'preview'
                  ? 'Show the generated tkz-euclide source'
                  : 'Show the compiled preview'
              }
            >
              {view === 'preview' ? '</> Source' : '🖼 Preview'}
            </button>
            <button
              type="button"
              className="tkz-save"
              onClick={handleSave}
              title="Download the tkz-euclide source as construction.tex (compile with pdflatex)"
            >
              💾 Save
            </button>
          </div>
        )}
        <button
          type="button"
          className="sidebar-toggle"
          onClick={() => setOpen((value) => !value)}
          title={open ? 'Hide tkz-euclide pane' : 'Show tkz-euclide pane'}
        >
          {open ? '»' : '📐'}
        </button>
      </div>
      {open &&
        (view === 'preview' ? (
          <div className="tkz-preview">
            {error !== null ? (
              <div className="tkz-error">
                <strong>Compilation failed</strong>
                <pre>{error}</pre>
              </div>
            ) : pdf !== null ? (
              <>
                {compiling && <div className="tkz-status">Compiling…</div>}
                <PdfPreview data={pdf} />
              </>
            ) : (
              <div className="tkz-status">Compiling…</div>
            )}
          </div>
        ) : (
          <pre className="tkz-source" tabIndex={0}>
            {source}
          </pre>
        ))}
    </aside>
  );
}