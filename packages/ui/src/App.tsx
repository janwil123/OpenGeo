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

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from 'react';
import { loadConstruction, serializeConstruction } from 'kernel';
import { AlgebraSidebar } from './components/AlgebraSidebar';
import { Canvas, DEFAULT_VIEWPORT } from './components/Canvas';
import { SettingsMenu } from './components/SettingsMenu';
import { TkzPreview } from './components/TkzPreview';
import { downloadTextFile } from './download';
import { Gallery } from './gallery/Gallery';
import type { Sketch } from './gallery/sketchFiles';
import { getKernelVersion, kernel, subscribeKernel } from './kernelStore';
import { APP_VERSION } from 'virtual:app-version';
import './App.css';

function App() {
  // Re-render whenever the kernel mutates (the version counter is the snapshot).
  const version = useSyncExternalStore(subscribeKernel, getKernelVersion);

  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showGallery, setShowGallery] = useState(false);
  // The gallery drawing whose description is on the canvas, with the ids of
  // its objects: the description goes away with the last of them.
  const [opened, setOpened] = useState<{ sketch: Sketch; ids: Set<string> } | null>(null);
  const [fitRequest, setFitRequest] = useState(0);

  // The canvas viewport scale (px per world unit), kept in a ref so that
  // zooming does not re-render the tree. The tkz-euclide pane reads it
  // when it recomputes the export, to convert dragged-label offsets from
  // screen pixels into world-faithful pt offsets at the current zoom.
  const viewportScaleRef = useRef(DEFAULT_VIEWPORT.scale);
  const handleViewportScaleChange = useCallback((scale: number) => {
    viewportScaleRef.current = scale;
  }, []);

  // Clear the selection if the selected object was removed (e.g. cascade delete).
  useEffect(() => {
    if (selectedId !== null && !kernel.hasObject(selectedId)) {
      setSelectedId(null);
    }
  }, [version, selectedId]);

  // Forget the gallery drawing once it is gone (cleared or undone); later
  // objects may get the same ids.
  useEffect(() => {
    if (opened && !kernel.listObjects().some(({ id }) => opened.ids.has(id))) setOpened(null);
  }, [version, opened]);

  const objects = kernel.listObjects();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text) return;
    try {
      kernel.define(text);
      setInput('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // --- file operations: native save/load (tkz-euclide lives in its pane) ---

  const handleSave = () => {
    try {
      downloadTextFile('construction.geo', serializeConstruction(kernel));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleOpenFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // allow re-selecting the same file later
    if (!file) return;
    try {
      openConstruction(await file.text());
      setOpened(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  /** Replace the drawing (one undo step) and show all of the new one. */
  const openConstruction = (text: string) => {
    loadConstruction(kernel, text);
    setSelectedId(null);
    setError(null);
    setFitRequest((value) => value + 1);
  };

  const handleOpenSketch = (sketch: Sketch) => {
    openConstruction(sketch.source);
    setOpened({ sketch, ids: new Set(kernel.listObjects().map(({ id }) => id)) });
    setShowGallery(false);
  };

  return (
    <div className="app">
      <header className="header">
        <div className="header-row">
          <div>
            <h1>
              OpenGeo <span className="version">v{APP_VERSION}</span>
            </h1>
          </div>
          <div className="file-actions">
            <div className="settings-menu-container">
              <button
                type="button"
                className="settings-button"
                onClick={() => setShowSettingsMenu(!showSettingsMenu)}
                title="Settings"
                aria-label="Open settings menu"
              >
                ⚙️
              </button>
              {showSettingsMenu && (
                <SettingsMenu onClose={() => setShowSettingsMenu(false)} />
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGallery(true)}
              title="Example drawings: theorems, constructions and moving pictures"
            >
              📚 Gallery
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={objects.length === 0}
              title="Save the construction to a .geo file (one definition per line, reloadable)"
            >
              💾 Save
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Open a saved .geo construction file (replaces the current construction)"
            >
              📂 Open
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".geo,.txt"
              hidden
              onChange={handleOpenFile}
            />
          </div>
        </div>
      </header>

      <div className="workspace">
        <div className="canvas-area">
          <Canvas
            selectedId={selectedId}
            onSelect={setSelectedId}
            onViewportScaleChange={handleViewportScaleChange}
            fitRequest={fitRequest}
          />
          {opened && (
            <div className="sketch-note">
              <div>
                <strong>{opened.sketch.title}</strong>
                <p>{opened.sketch.about}</p>
                <p className="sketch-note-try">{opened.sketch.tryThis}</p>
              </div>
              <button
                type="button"
                className="sketch-note-close"
                onClick={() => setOpened(null)}
                aria-label="Hide the description"
                title="Hide the description"
              >
                ✕
              </button>
            </div>
          )}
        </div>
        <AlgebraSidebar selectedId={selectedId} onSelect={setSelectedId} />
        <TkzPreview viewportScaleRef={viewportScaleRef} />
      </div>

      {showGallery && (
        <Gallery onOpen={handleOpenSketch} onClose={() => setShowGallery(false)} />
      )}

      {error && <div className="error">{error}</div>}

      <form className="input-bar" onSubmit={handleSubmit}>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Try:  A = Point(1, 2)   ·   f(x) = x^2   ·   g(x) = Derivative(f)   ·   L = Line(A, B)   ·   c = Circle(A, 5)   ·   x = |AB| / |BC|"
          spellCheck={false}
          autoComplete="off"
        />
        <button type="submit">Add</button>
      </form>
    </div>
  );
}

export default App;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}