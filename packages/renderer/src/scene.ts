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

import { formatMeasurement, isCircle, isLine, isPoint, isSegment, segmentEndpointLabel } from 'kernel';
import type { GeoObject, Line2, LineStyle, ObjectKind, Point2, Segment2 } from 'kernel';
import { labelRuns, plainText, type LabelRun } from './labelText.js';
import {
  DRAGGED_LABEL_DISTANCE_PX,
  RIGHT_ANGLE_DOT_RADIUS_PX,
  angleMarkOf,
  type RightAngleStyle,
} from './angleMark.js';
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
  /** `passive` shapes take no clicks. */
  | { type: 'polyline'; points: ScreenPoint[]; passive?: boolean }
  | {
      type: 'circle';
      center: ScreenPoint;
      radius: number;
      /**
       * True for area marks: the circle is drawn as a filled disc (the
       * measured region) instead of a stroke.
       */
      filled?: boolean;
    }
  /**
   * A filled polygon in screen coordinates — the area mark of a polygon
   * measurement (`Area(p1, p2, ...)`): the region between its vertices.
   */
  | { type: 'polygon'; points: ScreenPoint[] }
  | { type: 'dot'; center: ScreenPoint; radius: number; passive?: boolean }
  | {
      type: 'label';
      position: ScreenPoint;
      text: string;
      /** The same text in pieces, when it is more than a line of text. */
      runs?: LabelRun[];
      /**
       * Horizontal text anchor at `position`: `start` (default — the text
       * extends to the right, as for point labels) or `middle` (the text is
       * centered on the position, as for measurement labels).
       */
      anchor?: 'start' | 'middle';
      /**
       * The `labelOffset` that keeps the label where it is now: what a drag
       * starts from. Absent when that is simply the object's own offset.
       */
      dragOffset?: { dx: number; dy: number };
    };

export interface RenderOptions {
  /** Evaluates a function object at `x` (wired to the kernel by the UI). */
  evalFunction?: (object: GeoObject, x: number) => number;
  /** Number of decimal places for measurement values (lengths and angles). Defaults to 2. */
  measurementPrecision?: number;
  /** How right angles are marked. Defaults to `square`. */
  rightAngleStyle?: RightAngleStyle;
}

export interface RenderedObject {
  id: string;
  kind: ObjectKind;
  label: string;
  /** The object's line style, unless it is the default. */
  lineStyle?: LineStyle;
  primitives: Primitive[];
}

/** Radius (px) of point markers. */
const POINT_RADIUS = 4;
/**
 * Default label offset from a point marker (px, screen coordinates —
 * y grows downwards): below-right of the point, the placement
 * tkz-euclide uses by default for point labels (`label style` is
 * `below right`), so the canvas and the tkz export place untouched
 * labels alike.
 */
const DEFAULT_LABEL_OFFSET = { x: 8, y: 12 };
/** Number of segments the angle arc polyline is sampled with. */
const ANGLE_ARC_STEPS = 24;
/** Perpendicular offset (px) of a length label from the measured segment. */
const LENGTH_LABEL_OFFSET_PX = 12;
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
  // Measurement marks reference their measured geometry through `deps`
  // (labels), so the renderer needs the full object list to resolve them.
  const byLabel = new Map<string, GeoObject>();
  for (const object of objects) byLabel.set(object.label, object);
  // Hidden objects draw nothing — the algebra pane is where they are
  // managed (shown dimmed, with a control to show them again).
  return objects
    .filter((object) => !object.hidden)
    .map((object) => ({
      id: object.id,
      kind: object.kind,
      label: object.label,
      lineStyle: object.lineStyle,
      primitives: renderObject(object, vp, size, options, byLabel),
    }));
}

function renderObject(
  object: GeoObject,
  vp: Viewport,
  size: Size,
  options: RenderOptions,
  byLabel: Map<string, GeoObject>,
): Primitive[] {
  const value = object.value;

  // A nonexistent object — a missing intersection point, or something that
  // depends on one — draws nothing. It stays recorded in the kernel and
  // reappears on the canvas as soon as its geometry intersects again.
  if (value === null) return [];

  if (isPoint(value)) {
    const screen = worldToScreen(value, vp, size);
    const offset = object.labelOffset;
    return [
      { type: 'dot', center: screen, radius: POINT_RADIUS },
      {
        type: 'label',
        position: {
          x: screen.x + DEFAULT_LABEL_OFFSET.x + (offset?.dx ?? 0),
          y: screen.y + DEFAULT_LABEL_OFFSET.y + (offset?.dy ?? 0),
        },
        text: object.label,
      },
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
    // A function that depends on an object that does not exist (yet) plots
    // nothing — its expression cannot be evaluated against a missing value.
    if (object.deps.some((dep) => byLabel.get(dep)?.value === null)) return [];
    return sampleFunction(object, vp, size, options);
  }

  if (Array.isArray(value)) {
    // Point lists (e.g. intersection results): a dot and an indexed label
    // (I[1], I[2], …) per point — the kernel's reference syntax, so each
    // point is individually identifiable on the canvas.
    const primitives: Primitive[] = [];
    const offset = object.labelOffset;
    value.forEach((p, i) => {
      if (!isPoint(p)) return;
      const screen = worldToScreen(p, vp, size);
      primitives.push({ type: 'dot', center: screen, radius: POINT_RADIUS });
      primitives.push({
        type: 'label',
        position: {
          x: screen.x + DEFAULT_LABEL_OFFSET.x + (offset?.dx ?? 0),
          y: screen.y + DEFAULT_LABEL_OFFSET.y + (offset?.dy ?? 0),
        },
        text: `${object.label}_${i + 1}`,
      });
    });
    return primitives;
  }

  if (object.measurement) {
    // The mark disappears together with the geometry it measures: hiding
    // the measured object (or one of its points) hides the mark.
    if (object.deps.some((dep) => byLabel.get(dep)?.hidden)) return [];
    return measurementPrimitives(object, vp, size, byLabel, options);
  }

  // Numbers and anything else have no visual representation.
  return [];
}

// ---------------------------------------------------------------------------
// Measurement marks
// ---------------------------------------------------------------------------

/**
 * The on-canvas mark of a measurement object: a value label next to the
 * measured segment (length), an arc with the degree value or a right-angle
 * mark at the vertex (angle), or a filled region with the value inside (area). The measured
 * geometry is resolved from `deps`; when it cannot be resolved (deps
 * changed shape, missing objects), no mark is drawn.
 */
function measurementPrimitives(
  object: GeoObject,
  vp: Viewport,
  size: Size,
  byLabel: Map<string, GeoObject>,
  options: RenderOptions,
): Primitive[] {
  if (object.measurement === 'angle') return angleMark(object, vp, size, byLabel, options);
  if (object.measurement === 'area') return areaMark(object, vp, size, byLabel, options);
  return lengthMark(object, vp, size, byLabel, options);
}

/** Length mark: the value at the midpoint of the measured segment. */
function lengthMark(
  object: GeoObject,
  vp: Viewport,
  size: Size,
  byLabel: Map<string, GeoObject>,
  options: RenderOptions,
): Primitive[] {
  let a: Point2 | null = null;
  let b: Point2 | null = null;
  if (object.deps.length === 1) {
    const measured = byLabel.get(object.deps[0]);
    if (measured && isSegment(measured.value)) {
      a = measured.value.p1;
      b = measured.value.p2;
    }
  } else if (object.deps.length === 2) {
    const first = byLabel.get(object.deps[0]);
    const second = byLabel.get(object.deps[1]);
    if (first && second && isPoint(first.value) && isPoint(second.value)) {
      a = first.value;
      b = second.value;
    }
  }
  if (!a || !b) return [];

  const sa = worldToScreen(a, vp, size);
  const sb = worldToScreen(b, vp, size);
  // Offset perpendicular to the segment, on the upper side in screen space
  // (screen y grows downwards), so the label does not sit on the line.
  let nx = sb.y - sa.y;
  let ny = sa.x - sb.x;
  const norm = Math.hypot(nx, ny);
  if (norm === 0) return [];
  nx /= norm;
  ny /= norm;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const userOffset = object.labelOffset;
  // The mark references the measured endpoints rather than a separate
  // name: |AB| = 5 — a segment's endpoint labels (its deps), or the two
  // points directly for a point-pair measurement.
  let targetLabel = object.deps.join('');
  if (object.deps.length === 1) {
    const measured = byLabel.get(object.deps[0]);
    targetLabel = measured ? segmentEndpointLabel(measured) : object.deps[0];
  }
  return [
    {
      type: 'label',
      position: {
        x: (sa.x + sb.x) / 2 + nx * LENGTH_LABEL_OFFSET_PX + (userOffset?.dx ?? 0),
        y: (sa.y + sb.y) / 2 + ny * LENGTH_LABEL_OFFSET_PX + (userOffset?.dy ?? 0),
      },
      text: `|${targetLabel}| = ${formatMeasurement(object, options.measurementPrecision)}`,
      // Centered on the mark position, so the label sits symmetrically
      // over the segment's midpoint.
      anchor: 'middle',
    },
  ];
}

/**
 * Area mark: the measured region filled — a disc for a circle
 * (`Area(c)`, value at the center), a polygon for `Area(p1, p2, ...)`
 * (value at the centroid) — with the value label inside. Like the other
 * marks, the user's label offset moves the label.
 */
function areaMark(
  object: GeoObject,
  vp: Viewport,
  size: Size,
  byLabel: Map<string, GeoObject>,
  options: RenderOptions,
): Primitive[] {
  const text = formatMeasurement(object, options.measurementPrecision);
  const userOffset = object.labelOffset;

  // A single circle dep: the disc itself, value at its center.
  if (object.deps.length === 1) {
    const measured = byLabel.get(object.deps[0]);
    if (!measured || !isCircle(measured.value)) return [];
    const center = worldToScreen(measured.value.center, vp, size);
    return [
      { type: 'circle', center, radius: measured.value.radius * vp.scale, filled: true },
      {
        type: 'label',
        position: { x: center.x + (userOffset?.dx ?? 0), y: center.y + (userOffset?.dy ?? 0) },
        text,
        anchor: 'middle',
      },
    ];
  }

  // Three or more point deps: the polygon they form, value at the centroid.
  if (object.deps.length < 3) return [];
  const vertices: Point2[] = [];
  for (const dep of object.deps) {
    const target = byLabel.get(dep);
    if (!target || !isPoint(target.value)) return [];
    vertices.push(target.value);
  }
  const centroid = vertices.reduce<Point2>(
    (acc, v) => ({ kind: 'point', x: acc.x + v.x / vertices.length, y: acc.y + v.y / vertices.length }),
    { kind: 'point', x: 0, y: 0 },
  );
  const screenCentroid = worldToScreen(centroid, vp, size);
  return [
    { type: 'polygon', points: vertices.map((v) => worldToScreen(v, vp, size)) },
    {
      type: 'label',
      position: { x: screenCentroid.x + (userOffset?.dx ?? 0), y: screenCentroid.y + (userOffset?.dy ?? 0) },
      text,
      anchor: 'middle',
    },
  ];
}

/**
 * Angle mark: arcs between the arms, possibly ticked, or for a right angle
 * the standard mark in the chosen style, and the angle's value or name.
 */
function angleMark(
  object: GeoObject,
  vp: Viewport,
  size: Size,
  byLabel: Map<string, GeoObject>,
  options: RenderOptions,
): Primitive[] {
  const mark = angleMarkOf(object, byLabel);
  if (!mark) return [];
  const vertex = worldToScreen(mark.vertex, vp, size);
  // Screen y grows downwards, the mark's directions are y-up.
  const at = (radius: number, direction: number): ScreenPoint => ({
    x: vertex.x + radius * Math.cos(direction),
    y: vertex.y - radius * Math.sin(direction),
  });
  const bisector = mark.start + mark.sweep / 2;

  const primitives: Primitive[] = [];

  if (mark.hasRightAngleSymbol && options.rightAngleStyle !== 'arc-dot') {
    const a = at(mark.squareSide, mark.start);
    const b = at(mark.squareSide, mark.start + mark.sweep);
    const corner = at(mark.squareSide * Math.SQRT2, bisector);
    primitives.push(
      { type: 'polyline', points: [a, corner, b] },
      // The sides on the arms: visible when the arms themselves are not
      // drawn, but they must not take the clicks meant for the arms.
      { type: 'polyline', points: [a, vertex, b], passive: true },
    );
  } else {
    for (const radius of mark.arcs) {
      const points: ScreenPoint[] = [];
      for (let i = 0; i <= ANGLE_ARC_STEPS; i++) {
        points.push(at(radius, mark.start + (mark.sweep * i) / ANGLE_ARC_STEPS));
      }
      primitives.push({ type: 'polyline', points });
    }
    for (const direction of mark.ticks) {
      const [from, to] = mark.tickSpan;
      primitives.push({ type: 'segment', a: at(from, direction), b: at(to, direction) });
    }
    if (mark.hasRightAngleSymbol) {
      primitives.push({
        type: 'dot',
        center: at(mark.arcs[0] / 2, bisector),
        radius: RIGHT_ANGLE_DOT_RADIUS_PX,
        passive: true,
      });
    }
  }

  if (mark.label !== null) {
    const position = at(mark.labelRadius + mark.labelGap, bisector);
    const runs = mark.label === 'text' ? labelRuns(object.angleStyle?.text ?? '') : [];
    const dragOrigin = at(DRAGGED_LABEL_DISTANCE_PX, bisector);
    primitives.push({
      type: 'label',
      position: {
        x: position.x + (object.labelOffset?.dx ?? 0),
        y: position.y + (object.labelOffset?.dy ?? 0),
      },
      text:
        mark.label === 'text'
          ? plainText(runs)
          : mark.label === 'name'
            ? object.label
            : formatMeasurement(object, options.measurementPrecision),
      ...(runs.some((run) => run.script || run.fraction) ? { runs } : {}),
      // Centered on the mark position along the angle bisector.
      anchor: 'middle',
      ...(object.labelOffset
        ? {}
        : { dragOffset: { dx: position.x - dragOrigin.x, dy: position.y - dragOrigin.y } }),
    });
  }
  return primitives;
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