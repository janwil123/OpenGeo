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
 * The scene translator: turns kernel objects into style-agnostic visual
 * primitives in *screen coordinates*. The UI layer (SVG/Canvas) only has
 * to draw what it receives — no kernel logic, no viewport math.
 *
 * Pure and headless: function objects are sampled through an injected
 * `evalFunction` callback provided by the kernel layer.
 */

import { isCircle, isLine, isPoint, isSegment } from 'kernel';
import type { GeoObject, Line2, ObjectKind, Point2 } from 'kernel';
import {
  worldBounds,
  worldToScreen,
  type Bounds,
  type Size,
  type ScreenPoint,
  type Viewport,
} from './viewport.js';

export type Primitive =
  | { type: 'segment'; a: ScreenPoint; b: ScreenPoint }
  | { type: 'polyline'; points: ScreenPoint[] }
  | { type: 'circle'; center: ScreenPoint; radius: number }
  | { type: 'dot'; center: ScreenPoint; radius: number }
  | { type: 'label'; position: ScreenPoint; text: string };

export interface RenderOptions {
  /** Evaluates a function object at `x` (wired to the kernel by the UI). */
  evalFunction?: (object: GeoObject, x: number) => number;
}

export interface RenderedObject {
  id: string;
  kind: ObjectKind;
  label: string;
  primitives: Primitive[];
}

/** Radius (px) of point markers. */
const POINT_RADIUS = 4;
/** Label offset (px) from a point marker. */
const LABEL_OFFSET = { x: 8, y: -8 };
/** One function sample every N screen pixels. */
const SAMPLE_STEP_PX = 2;
/** |y| beyond this (world units) is treated as a plotting artifact. */
const Y_ABSOLUTE_LIMIT = 1e9;

/** Render all objects, in the given order, into screen-space primitives. */
export function renderObjects(
  objects: GeoObject[],
  vp: Viewport,
  size: Size,
  options: RenderOptions = {},
): RenderedObject[] {
  return objects.map((object) => ({
    id: object.id,
    kind: object.kind,
    label: object.label,
    primitives: renderObject(object, vp, size, options),
  }));
}

function renderObject(
  object: GeoObject,
  vp: Viewport,
  size: Size,
  options: RenderOptions,
): Primitive[] {
  const value = object.value;

  if (isPoint(value)) {
    const screen = worldToScreen(value, vp, size);
    return [
      { type: 'dot', center: screen, radius: POINT_RADIUS },
      { type: 'label', position: { x: screen.x + LABEL_OFFSET.x, y: screen.y + LABEL_OFFSET.y }, text: object.label },
    ];
  }

  if (isLine(value)) {
    const clipped = clipLineToBounds(value, worldBounds(vp, size));
    if (!clipped) return [];
    return [
      { type: 'segment', a: worldToScreen(clipped[0], vp, size), b: worldToScreen(clipped[1], vp, size) },
    ];
  }

  if (isSegment(value)) {
    return [
      {
        type: 'segment',
        a: worldToScreen(value.p1, vp, size),
        b: worldToScreen(value.p2, vp, size),
      },
    ];
  }

  if (isCircle(value)) {
    return [
      {
        type: 'circle',
        center: worldToScreen(value.center, vp, size),
        radius: value.radius * vp.scale,
      },
    ];
  }

  if (object.kind === 'function') {
    return sampleFunction(object, vp, size, options);
  }

  if (Array.isArray(value)) {
    // Point lists (e.g. intersection results).
    const dots: Primitive[] = [];
    for (const p of value) {
      if (isPoint(p)) {
        dots.push({ type: 'dot', center: worldToScreen(p, vp, size), radius: POINT_RADIUS });
      }
    }
    return dots;
  }

  // Numbers and anything else have no visual representation.
  return [];
}

// ---------------------------------------------------------------------------
// Line clipping
// ---------------------------------------------------------------------------

/**
 * Clip an infinite line `a·x + b·y = c` to a world rectangle using a
 * parametric (Liang–Barsky style) interval intersection. Returns the two
 * endpoints in canonical order (sorted by x, then y), or null when the
 * line misses the rectangle entirely.
 */
export function clipLineToBounds(l: Line2, rect: Bounds): [Point2, Point2] | null {
  let p0x: number;
  let p0y: number;
  if (l.a !== 0) {
    p0x = l.c / l.a;
    p0y = 0;
  } else if (l.b !== 0) {
    p0x = 0;
    p0y = l.c / l.b;
  } else {
    return null; // degenerate line
  }

  // Direction vector along the line (perpendicular to the normal).
  const dx = -l.b;
  const dy = l.a;

  let t0 = -Infinity;
  let t1 = Infinity;

  // X constraint.
  if (Math.abs(dx) < 1e-12) {
    if (p0x < rect.xMin || p0x > rect.xMax) return null;
  } else {
    const ta = (rect.xMin - p0x) / dx;
    const tb = (rect.xMax - p0x) / dx;
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
  }

  // Y constraint.
  if (Math.abs(dy) < 1e-12) {
    if (p0y < rect.yMin || p0y > rect.yMax) return null;
  } else {
    const ta = (rect.yMin - p0y) / dy;
    const tb = (rect.yMax - p0y) / dy;
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
  }

  if (t1 <= t0) return null;

  const start: Point2 = { kind: 'point', x: p0x + dx * t0, y: p0y + dy * t0 };
  const end: Point2 = { kind: 'point', x: p0x + dx * t1, y: p0y + dy * t1 };
  // Canonical order, so the output is deterministic regardless of the
  // sign convention of (a, b, c).
  if (start.x > end.x || (start.x === end.x && start.y > end.y)) {
    return [end, start];
  }
  return [start, end];
}

// ---------------------------------------------------------------------------
// Function sampling
// ---------------------------------------------------------------------------

/**
 * Sample a function across the visible x-range and emit polylines in
 * screen space. Non-finite values and asymptote-sized jumps break the
 * curve into separate branches (so e.g. 1/x renders as two branches).
 */
function sampleFunction(
  object: GeoObject,
  vp: Viewport,
  size: Size,
  options: RenderOptions,
): Primitive[] {
  const evalFunction = options.evalFunction;
  if (!evalFunction) return [];

  const bounds = worldBounds(vp, size);
  const stepWorld = SAMPLE_STEP_PX / vp.scale;
  const xStart = bounds.xMin - stepWorld;
  const xEnd = bounds.xMax + stepWorld;
  const count = Math.ceil((xEnd - xStart) / stepWorld);

  const ySpan = bounds.yMax - bounds.yMin;
  const jumpLimit = ySpan * 4; // larger consecutive jumps mean an asymptote
  const yClampMin = bounds.yMin - 5 * ySpan;
  const yClampMax = bounds.yMax + 5 * ySpan;

  const primitives: Primitive[] = [];
  let branch: ScreenPoint[] = [];
  let prevY: number | null = null;

  const flush = () => {
    if (branch.length >= 2) primitives.push({ type: 'polyline', points: branch });
    branch = [];
  };

  for (let i = 0; i <= count; i++) {
    const x = xStart + i * stepWorld;
    let y: number;
    try {
      y = evalFunction(object, x);
    } catch {
      y = NaN;
    }

    if (!Number.isFinite(y) || Math.abs(y) > Y_ABSOLUTE_LIMIT) {
      flush();
      prevY = null;
      continue;
    }

    if (prevY !== null && Math.abs(y - prevY) > jumpLimit) {
      flush(); // asymptote: start a new branch
    }

    const clampedY = Math.min(Math.max(y, yClampMin), yClampMax);
    branch.push(worldToScreen({ kind: 'point', x, y: clampedY }, vp, size));
    prevY = y;
  }
  flush();

  return primitives;
}