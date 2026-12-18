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

import { Kernel } from 'kernel';

/**
 * The single kernel instance shared by the whole UI (the architecture's
 * "single source of truth"). Module-level so it survives component
 * remounts within a session.
 */
export const kernel = new Kernel();

// Seed a small demo construction so the app isn't empty on first load.
if (kernel.listObjects().length === 0) {
  kernel.define('A = Point(-3, 2)');
  kernel.define('B = Point(3, 4)');
  kernel.define('L = Line(A, B)');
  kernel.define('M = Midpoint(A, B)');
}

/** Stable references for useSyncExternalStore. */
export const subscribeKernel = (listener: () => void) => kernel.subscribe(listener);
export const getKernelVersion = () => kernel.getVersion();