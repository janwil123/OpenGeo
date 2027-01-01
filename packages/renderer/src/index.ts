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
 * The renderer package: headless translation of kernel objects into
 * visual primitives (the presentation layer from docs/architecture.md).
 *
 * - `viewport.ts` — camera math: world ↔ screen, zoom/pan, adaptive grid
 * - `scene.ts` — object → primitive rendering, line clipping, function sampling
 * - `angleMark.ts` — the angle mark both outputs share
 * - `labelText.ts` — labels in the user's own words, for both outputs
 * - `lineStyle.ts` — line types, widths and colors, for both outputs
 * - `tkz.ts` — construction export as tkz-euclide (LaTeX/TikZ) code
 */

export {
  defaultAngleStyle,
  shownAngleStyle,
  type RightAngleStyle,
  type ShownAngleStyle,
} from './angleMark.js';
export type { LabelRun } from './labelText.js';
export { LINE_COLOR_FORMS, svgLineStyle } from './lineStyle.js';
export * from './viewport.js';
export * from './scene.js';
export * from './tkz.js';
export * from './latex.js';