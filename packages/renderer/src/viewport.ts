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
 * The viewport: the camera between world coordinates and screen pixels.
 *
 * A viewport is a center point plus a uniform scale (pixels per world
 * unit). Using one scale for both axes keeps circles round and angles
 * true, regardless of the canvas aspect ratio.
 *
 * All functions are pure — the UI layer owns the state, this module owns
 * the math.
 */

import { isCircle, isPoint, isSegment } from 'kernel';
import type { GeoObject, Point2 } from 'kernel';

export interface Viewport {
  centerX: number;
  centerY: number;
  /** Pixels per world unit (identical on both axes). */
  scale: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface Bounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** Sanity limits for the zoom level (pixels per world unit). */
export const MIN_SCALE = 1e-3;
export const MAX_SCALE = 1e6;

function clampScale(scale: number): number {
  return Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
}

/** World → screen. Note the y-axis flip: screen y grows downward. */
export function worldToScreen(p: Point2, vp: Viewport, size: Size): ScreenPoint {
  return {
    x: size.width / 2 + (p.x - vp.centerX) * vp.scale,
    y: size.height / 2 - (p.y - vp.centerY) * vp.scale,
  };
}

/** Screen → world (inverse of {@link worldToScreen}). */
export function screenToWorld(p: ScreenPoint, vp: Viewport, size: Size): Point2 {
  return {
    kind: 'point',
    x: vp.centerX + (p.x - size.width / 2) / vp.scale,
    y: vp.centerY - (p.y - size.height / 2) / vp.scale,
  };
}

/** The world rectangle currently visible. */
export function worldBounds(vp: Viewport, size: Size): Bounds {
  const halfWidth = size.width / (2 * vp.scale);
  const halfHeight = size.height / (2 * vp.scale);
  return {
    xMin: vp.centerX - halfWidth,
    xMax: vp.centerX + halfWidth,
    yMin: vp.centerY - halfHeight,
    yMax: vp.centerY + halfHeight,
  };
}

/**
 * Zoom by `factor` (> 1 zooms in, < 1 zooms out), keeping the world point
 * under `screenPoint` (e.g. the mouse cursor) fixed on screen.
 */
export function zoomAt(
  vp: Viewport,
  factor: number,
  screenPoint: ScreenPoint,
  size: Size,
): Viewport {
  const scale = clampScale(vp.scale * factor);
  const anchor = screenToWorld(screenPoint, vp, size);
  return {
    centerX: anchor.x - (screenPoint.x - size.width / 2) / scale,
    centerY: anchor.y + (screenPoint.y - size.height / 2) / scale,
    scale,
  };
}

/** Pan by a screen-space drag delta (e.g. (dx, dy) pixels moved). */
export function panBy(vp: Viewport, delta: ScreenPoint): Viewport {
  return {
    ...vp,
    centerX: vp.centerX - delta.x / vp.scale,
    centerY: vp.centerY + delta.y / vp.scale,
  };
}

// ---------------------------------------------------------------------------
// Grid
// ---------------------------------------------------------------------------

/**
 * Target spacing (in pixels) between major grid lines. The minor lines sit at
 * `1 / MINOR_DIVISIONS` of this, so this value also sets how dense the minor
 * grid reads on screen (40px → 8px minors, 50px → 10px minors).
 */
const TARGET_GRID_SPACING_PX = 50;

/**
 * Number of minor (lighter) divisions each major division is split into —
 * the GeoGebra-style "thick division, five light subdivisions" grid.
 */
export const MINOR_DIVISIONS = 5;

/** The major grid step (in world units) for a viewport. */
export function gridStep(vp: Viewport, size: Size): number {
  return niceStep(TARGET_GRID_SPACING_PX / vp.scale);
}

/**
 * The world step used by the ▦ grid-snap mode: the **minor** grid step, so
 * points can land on any visible grid intersection (not just the major
 * divisions), capped at 1 — integer coordinates remain the snap target
 * whenever the minor step is 1 or coarser.
 */
export function gridSnapStep(vp: Viewport, size: Size): number {
  return Math.min(gridStep(vp, size) / MINOR_DIVISIONS, 1);
}

/** Snap a world coordinate to the nearest multiple of `step`. */
export function snapToStep(value: number, step: number): number {
  return parseFloat((Math.round(value / step) * step).toPrecision(12));
}

/**
 * Choose the "nice" grid step (1, 2, or 5 × 10^n) *closest* to `target`
 * (in log space). Picking the nearest — rather than the first step ≥ the
 * target — keeps the drawn spacing within ~1.6× of the target at every
 * zoom level instead of rounding up to a sparse multiple.
 */
export function niceStep(target: number): number {
  const power = Math.pow(10, Math.floor(Math.log10(target)));
  let best = 10 * power;
  let bestDistance = Infinity;
  for (const multiplier of [1, 2, 5, 10]) {
    const step = multiplier * power;
    const distance = Math.abs(Math.log(step / target));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = step;
    }
  }
  return best;
}

export interface GridLine {
  /** World coordinate of the line. */
  world: number;
  /** Screen coordinate: x for vertical lines, y for horizontal lines. */
  screen: number;
  /** Visual weight: `major` (thicker) or `minor` (lighter). */
  tier: GridLineTier;
}

/**
 * Visual weight tier of a grid line:
 * - `major` — a major division line (thicker)
 * - `minor` — one of the lighter subdivisions of a major division
 */
export type GridLineTier = 'major' | 'minor';

export interface GridScene {
  /** World distance between adjacent major grid lines. */
  step: number;
  /** World distance between adjacent minor grid lines (`step / MINOR_DIVISIONS`). */
  minorStep: number;
  vertical: GridLine[];
  horizontal: GridLine[];
  /** Screen x of the y-axis (world x = 0); null when off-screen. */
  yAxisX: number | null;
  /** Screen y of the x-axis (world y = 0); null when off-screen. */
  xAxisY: number | null;
}

/** Build the adaptive grid for the current viewport. */
export function buildGrid(vp: Viewport, size: Size): GridScene {
  const bounds = worldBounds(vp, size);
  const step = gridStep(vp, size);
  const minorStep = step / MINOR_DIVISIONS;
  const vertical = buildGridLines(bounds.xMin, bounds.xMax, step, minorStep, (world) =>
    worldToScreen({ kind: 'point', x: world, y: 0 }, vp, size).x,
  );
  const horizontal = buildGridLines(bounds.yMin, bounds.yMax, step, minorStep, (world) =>
    worldToScreen({ kind: 'point', x: 0, y: world }, vp, size).y,
  );

  const origin = worldToScreen({ kind: 'point', x: 0, y: 0 }, vp, size);
  const yAxisX = bounds.xMin <= 0 && 0 <= bounds.xMax ? origin.x : null;
  const xAxisY = bounds.yMin <= 0 && 0 <= bounds.yMax ? origin.y : null;

  return { step, minorStep, vertical, horizontal, yAxisX, xAxisY };
}

/**
 * Grid lines along one axis, covering `lo`..`hi`.
 *
 * Walks the range in integer multiples of the minor step (so positions never
 * accumulate float error) and marks every `MINOR_DIVISIONS`-th line as a
 * major division. Major positions come from the major step directly rather
 * than as a multiple of the minor step, so they stay exact.
 */
function buildGridLines(
  lo: number,
  hi: number,
  step: number,
  minorStep: number,
  toScreen: (world: number) => number,
): GridLine[] {
  const lines: GridLine[] = [];
  const kMin = Math.ceil(lo / minorStep - 1e-9);
  const kMax = Math.floor(hi / minorStep + 1e-9);
  for (let k = kMin; k <= kMax; k++) {
    const isMajor = k % MINOR_DIVISIONS === 0;
    const world = isMajor ? (k / MINOR_DIVISIONS) * step : k * minorStep;
    lines.push({ world, screen: toScreen(world), tier: isMajor ? 'major' : 'minor' });
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Fitting
// ---------------------------------------------------------------------------

/** Minimum world span (units) shown when fitting, so single points don't over-zoom. */
const MIN_FIT_SPAN = 4;

/**
 * Compute a viewport that shows all *bounded* geometry (points, segments,
 * circles, point lists) with a margin around it, so the default view has
 * plenty of plane context. Lines and functions are unbounded and therefore
 * ignored, as are hidden objects. Returns null when there is nothing to fit.
 */
export function fitToObjects(objects: GeoObject[], size: Size, margin = 0.3): Viewport | null {
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  const extend = (x: number, y: number) => {
    xMin = Math.min(xMin, x);
    xMax = Math.max(xMax, x);
    yMin = Math.min(yMin, y);
    yMax = Math.max(yMax, y);
  };

  for (const object of objects) {
    if (object.hidden) continue;
    const value = object.value;
    if (isPoint(value)) {
      extend(value.x, value.y);
    } else if (isSegment(value)) {
      extend(value.p1.x, value.p1.y);
      extend(value.p2.x, value.p2.y);
    } else if (isCircle(value)) {
      extend(value.center.x - value.radius, value.center.y - value.radius);
      extend(value.center.x + value.radius, value.center.y + value.radius);
    } else if (Array.isArray(value)) {
      for (const p of value) {
        if (isPoint(p)) extend(p.x, p.y);
      }
    }
  }

  if (!Number.isFinite(xMin)) return null;

  if (xMax - xMin < MIN_FIT_SPAN) {
    const center = (xMin + xMax) / 2;
    xMin = center - MIN_FIT_SPAN / 2;
    xMax = center + MIN_FIT_SPAN / 2;
  }
  if (yMax - yMin < MIN_FIT_SPAN) {
    const center = (yMin + yMax) / 2;
    yMin = center - MIN_FIT_SPAN / 2;
    yMax = center + MIN_FIT_SPAN / 2;
  }

  const mx = (xMax - xMin) * margin;
  const my = (yMax - yMin) * margin;
  xMin -= mx;
  xMax += mx;
  yMin -= my;
  yMax += my;

  // Uniform scale: fit whichever axis is more constraining.
  const scale = clampScale(Math.min(size.width / (xMax - xMin), size.height / (yMax - yMin)));
  return { centerX: (xMin + xMax) / 2, centerY: (yMin + yMax) / 2, scale };
}