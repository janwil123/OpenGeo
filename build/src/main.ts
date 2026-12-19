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

import { app, BrowserWindow, Menu, shell } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Use "OpenGeo" (rather than the workspace name "desktop") for the user data
// directory, menus, and crash reporting. Must be set before the app is ready.
app.setName('OpenGeo');

/** URL of the Vite dev server; set by `npm run desktop` (scripts/dev.mjs). */
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    title: 'OpenGeo',
    show: false,
    // Matches the app background (--bg) to avoid a white flash on startup.
    backgroundColor: '#f7f8fa',
    icon: join(fileURLToPath(new URL('..', import.meta.url)), 'resources', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  if (devServerUrl !== undefined) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    // Packaged app: the production Vite build ships as an extra resource
    // (see electron-builder.yml).
    void mainWindow.loadFile(join(process.resourcesPath, 'app', 'index.html'));
  }

  const contents = mainWindow.webContents;

  // Never navigate the window away from the app (this also blocks file
  // drops); real links open in the default browser instead.
  contents.on('will-navigate', (event, url) => {
    if (devServerUrl !== undefined && url.startsWith(new URL(devServerUrl).origin)) {
      return; // Reloads from the Vite dev server are fine.
    }
    event.preventDefault();
    if (/^https?:/u.test(url)) {
      void shell.openExternal(url);
    }
  });

  // Open links (target="_blank", window.open) in the default browser.
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/u.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Only one instance at a time: a second launch focuses the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow === null) {
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  });

  void app.whenReady().then(() => {
    // The packaged app ships its own controls (save/open/undo/redo buttons and
    // Ctrl+Z/Ctrl+Y shortcuts), so the default menu bar is dropped for a
    // cleaner, full-bleed canvas. Dev mode keeps the menu for DevTools/reload.
    if (devServerUrl === undefined) {
      Menu.setApplicationMenu(null);
    }

    createWindow();

    // macOS: re-create a window when the Dock icon is clicked.
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

// Linux/Windows: quit when the last window closes (macOS keeps the app alive).
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});