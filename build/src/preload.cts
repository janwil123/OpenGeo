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

import { contextBridge, ipcRenderer } from 'electron';

/**
 * The renderer's tkz-euclide pane compiles through this bridge when
 * running inside Electron (see packages/ui/src/compileClient.ts, which
 * picks the transport by environment); on the web the same protocol goes
 * to the compile endpoint (`/api/compile`) instead. The main process
 * resolves the tectonic toolchain and runs the shared compile core
 * (packages/compile) — see src/main.ts.
 */
contextBridge.exposeInMainWorld('opengeo', {
  compile: (tex: string) => ipcRenderer.invoke('opengeo:compile', tex),
});