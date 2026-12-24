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

import { useEffect, useState, useSyncExternalStore } from 'react';
import { toTkzEuclid } from 'renderer';
import { downloadTextFile } from '../download';
import { getKernelVersion, kernel, subscribeKernel } from '../kernelStore';

/**
 * The tkz-euclide pane: shows the LaTeX/TikZ export of the current
 * construction live (recomputed, debounced, whenever the kernel changes)
 * and offers a Save button that downloads it as `construction.tex`.
 *
 * The pane is collapsible like the algebra sidebar; while collapsed only
 * the toggle button remains.
 */
export function TkzPreview() {
  const [open, setOpen] = useState(true);
  const version = useSyncExternalStore(subscribeKernel, getKernelVersion);

  // Recompute the export with a short debounce so that dragging or typing
  // does not run the exporter on every frame; the pane settles ~250 ms
  // after the last change.
  const [source, setSource] = useState(() => toTkzEuclid(kernel.listObjects()));
  useEffect(() => {
    const timer = setTimeout(
      () => setSource(toTkzEuclid(kernel.listObjects())),
      250,
    );
    return () => clearTimeout(timer);
  }, [version]);

  const handleSave = () => {
    downloadTextFile('construction.tex', source);
  };

  return (
    <aside className={`tkz-pane${open ? '' : ' collapsed'}`}>
      <div className="tkz-header">
        {open && <h2 className="sidebar-title">tkz-euclide</h2>}
        {open && (
          <button
            type="button"
            className="tkz-save"
            onClick={handleSave}
            title="Download the tkz-euclide source as construction.tex (compile with pdflatex)"
          >
            💾 Save
          </button>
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
      {open && (
        <pre className="tkz-source" tabIndex={0}>
          {source}
        </pre>
      )}
    </aside>
  );
}