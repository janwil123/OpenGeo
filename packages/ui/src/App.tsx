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

import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from 'react';
import { loadConstruction, serializeConstruction } from 'kernel';
import { toTkzEuclid } from 'renderer';
import { AlgebraSidebar } from './components/AlgebraSidebar';
import { Canvas } from './components/Canvas';
import { SettingsMenu } from './components/SettingsMenu';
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

  // Clear the selection if the selected object was removed (e.g. cascade delete).
  useEffect(() => {
    if (selectedId !== null && !kernel.hasObject(selectedId)) {
      setSelectedId(null);
    }
  }, [version, selectedId]);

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

  // --- file operations: native save/load + tkz-euclide export ---------------

  const downloadTextFile = (filename: string, text: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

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
      loadConstruction(kernel, await file.text());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleExportTkz = () => {
    try {
      downloadTextFile('construction.tex', toTkzEuclid(kernel.listObjects()));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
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
            <button
              type="button"
              onClick={handleExportTkz}
              disabled={objects.length === 0}
              title="Export the construction as tkz-euclide LaTeX (compile with pdflatex)"
            >
              📐 tkz-euclide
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
        <Canvas selectedId={selectedId} onSelect={setSelectedId} />
        <AlgebraSidebar selectedId={selectedId} onSelect={setSelectedId} />
      </div>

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