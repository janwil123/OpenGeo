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
 * Pure 2D geometry: constructors, measurements, transformations and
 * intersections. No DOM, no state — every function here is deterministic
 * and side-effect free, which keeps the kernel headless and testable.
 *
 * All comparisons use epsilon-based equality (see numeric.ts).
 */

import { EPSILON, almostZero } from './numeric.js';
import type { Circle2, Line2, Point2, Segment2 } from './types.js';

// ---------------------------------------------------------------------------
// Type guards and validation
// ---------------------------------------------------------------------------

export function isPoint(value: unknown): value is Point2 {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Point2).kind === 'point' &&
    Number.isFinite((value as Point2).x) &&
    Number.isFinite((value as Point2).y)
  );
}

export function isLine(value: unknown): value is Line2 {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Line2).kind === 'line' &&
    Number.isFinite((value as Line2).a) &&
    Number.isFinite((value as Line2).b) &&
    Number.isFinite((value as Line2).c)
  );
}

export function isSegment(value: unknown): value is Segment2 {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Segment2).kind === 'segment' &&
    isPoint((value as Segment2).p1) &&
    isPoint((value as Segment2).p2)
  );
}

export function isCircle(value: unknown): value is Circle2 {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Circle2).kind === 'circle' &&
    isPoint((value as Circle2).center) &&
    Number.isFinite((value as Circle2).radius)
  );
}

/**
 * Errors in this module come in two kinds. Arguments of the wrong type are
 * a mistake in the definition: `TypeError`. Arguments of the right type
 * that do not determine a result (coincident points, a radius of zero, …)
 * throw a plain `Error`: the kernel treats an object that gets there while
 * the construction moves as *nonexistent*, not as an error.
 */
function expectFinite(value: unknown, message: string): number {
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return value;
    throw new Error(message);
  }
  // mathjs yields a complex number for e.g. the root of a negative one.
  const isComplex = (value as { isComplex?: unknown } | null | undefined)?.isComplex === true;
  throw isComplex ? new Error(message) : new TypeError(message);
}

function expectPoint(value: unknown, context: string): Point2 {
  if (!isPoint(value)) {
    throw new TypeError(`${context}: expected a point`);
  }
  return value;
}

function expectLine(value: unknown, context: string): Line2 {
  if (!isLine(value)) {
    throw new TypeError(`${context}: expected a line`);
  }
  return value;
}

function expectCircle(value: unknown, context: string): Circle2 {
  if (!isCircle(value)) {
    throw new TypeError(`${context}: expected a circle`);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Constructors
// ---------------------------------------------------------------------------

/** Create a point from numeric coordinates. */
export function point(x: number, y: number): Point2 {
  const message = 'Point: coordinates must be finite numbers';
  return { kind: 'point', x: expectFinite(x, message), y: expectFinite(y, message) };
}

/** Create a segment between two points. */
export function segment(p1: unknown, p2: unknown): Segment2 {
  return {
    kind: 'segment',
    p1: expectPoint(p1, 'Segment'),
    p2: expectPoint(p2, 'Segment'),
  };
}

/**
 * Create a circle. Accepted forms:
 * - `Circle(center, radius)` — positive numeric radius
 * - `Circle(center, pointOnCircle)`
 * - `Circle(p1, p2, p3)` — the circle through three points (circumcircle)
 */
export function circle(...args: unknown[]): Circle2 {
  if (args.length === 3) {
    return circumcircle(args[0], args[1], args[2]);
  }
  if (args.length !== 2) {
    throw new TypeError('Circle: expected a center with a radius or point, or three points');
  }
  const [center, radiusOrPoint] = args;
  const c = expectPoint(center, 'Circle');
  if (typeof radiusOrPoint === 'number') {
    if (!Number.isFinite(radiusOrPoint) || radiusOrPoint <= 0) {
      throw new Error('Circle: radius must be a positive number');
    }
    return { kind: 'circle', center: c, radius: radiusOrPoint };
  }
  if (!isPoint(radiusOrPoint)) {
    expectFinite(radiusOrPoint, 'Circle: expected a point or a positive radius');
  }
  const onCircle = expectPoint(radiusOrPoint, 'Circle');
  const radius = distance(c, onCircle);
  if (radius <= EPSILON) {
    throw new Error('Circle: the center and the point on the circle must differ');
  }
  return { kind: 'circle', center: c, radius };
}

/**
 * The circle through three points (the circumcircle): its center is the
 * intersection of the perpendicular bisectors of the sides. Rejects
 * collinear (or coincident) points, where no unique circle exists.
 */
export function circumcircle(p1: unknown, p2: unknown, p3: unknown): Circle2 {
  const a = expectPoint(p1, 'Circle');
  const b = expectPoint(p2, 'Circle');
  const c = expectPoint(p3, 'Circle');
  // 2× the signed-area determinant; zero exactly for collinear points.
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (almostZero(d)) {
    throw new Error('Circle: the three points are collinear (or not distinct)');
  }
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const center: Point2 = {
    kind: 'point',
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
  return { kind: 'circle', center, radius: distance(center, a) };
}

/**
 * The incenter of the triangle ABC: where the three internal angle
 * bisectors meet — the center of the inscribed circle. It is the
 * vertices' weighted average with the opposite side lengths as weights
 * (the bisector-length ratio). Rejects collinear (or coincident) points:
 * a degenerate "triangle" has no incenter.
 */
export function incenter(p1: unknown, p2: unknown, p3: unknown): Point2 {
  const a = expectPoint(p1, 'Incenter');
  const b = expectPoint(p2, 'Incenter');
  const c = expectPoint(p3, 'Incenter');
  // 2× the signed-area determinant; zero exactly for collinear points.
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (almostZero(d)) {
    throw new Error('Incenter: the three points are collinear (or not distinct)');
  }
  // Side lengths opposite the vertices: the barycentric weights.
  const la = distance(b, c);
  const lb = distance(c, a);
  const lc = distance(a, b);
  return {
    kind: 'point',
    x: (la * a.x + lb * b.x + lc * c.x) / (la + lb + lc),
    y: (la * a.y + lb * b.y + lc * c.y) / (la + lb + lc),
  };
}

/**
 * The circumcenter of the triangle ABC: the point equidistant from all
 * three vertices — the center of the circumcircle (the intersection of
 * the perpendicular bisectors of the sides). Rejects collinear (or
 * coincident) points, where no unique center exists.
 */
export function circumcenter(p1: unknown, p2: unknown, p3: unknown): Point2 {
  const a = expectPoint(p1, 'Circumcenter');
  const b = expectPoint(p2, 'Circumcenter');
  const c = expectPoint(p3, 'Circumcenter');
  // 2× the signed-area determinant; zero exactly for collinear points.
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (almostZero(d)) {
    throw new Error('Circumcenter: the three points are collinear (or not distinct)');
  }
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  return {
    kind: 'point',
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
}

// ---------------------------------------------------------------------------
// Derived geometry
// ---------------------------------------------------------------------------

/**
 * The line through two distinct points, in standard form
 * `a·x + b·y = c` where (a, b) is a normal vector of the line.
 */
export function lineThrough(p1: unknown, p2: unknown): Line2 {
  const a = expectPoint(p1, 'Line');
  const b = expectPoint(p2, 'Line');
  if (a.x === b.x && a.y === b.y) {
    throw new Error('Line: the two points must be distinct');
  }
  const na = a.y - b.y;
  const nb = b.x - a.x;
  return { kind: 'line', a: na, b: nb, c: na * a.x + nb * a.y };
}

/**
 * The midpoint of two points — or, given a single segment, of its
 * endpoints (`Midpoint(s)`), so a segment's midpoint follows its
 * endpoints when they move.
 */
export function midpoint(...args: unknown[]): Point2 {
  if (args.length === 1 && isSegment(args[0])) {
    return midpoint(args[0].p1, args[0].p2);
  }
  if (args.length !== 2) {
    throw new TypeError('Midpoint: expected a segment, or two points');
  }
  const a = expectPoint(args[0], 'Midpoint');
  const b = expectPoint(args[1], 'Midpoint');
  return { kind: 'point', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * The point on `object` closest to `(x, y)` — the attachment used when a
 * point is placed on a line, segment or circle. For a line this is the
 * foot of the perpendicular (the projection); for a segment, the
 * projection is clamped to the endpoints, so the result never leaves the
 * segment; for a circle, the radial projection from the center (a click
 * on the center itself is ambiguous — every point is equidistant — and
 * resolves to the point east of the center). The result depends on the
 * object and the (fixed) coordinates only, so it stays on the object when
 * that object moves.
 */
export function foot(object: unknown, x: unknown, y: unknown): Point2 {
  const message = 'Foot: expected a line, segment or circle and two numbers';
  return footAt(object, expectFinite(x, message), expectFinite(y, message));
}

function footAt(object: unknown, x: number, y: number): Point2 {
  if (isCircle(object)) {
    const { center, radius } = object;
    const dx = x - center.x;
    const dy = y - center.y;
    const norm = Math.hypot(dx, dy);
    if (almostZero(norm)) {
      return { kind: 'point', x: center.x + radius, y: center.y };
    }
    return {
      kind: 'point',
      x: center.x + (radius * dx) / norm,
      y: center.y + (radius * dy) / norm,
    };
  }
  if (isSegment(object)) {
    const { p1, p2 } = object;
    const support = supportingLine(object);
    if (!support) {
      // Degenerate (zero-length) segment: its only point is p1.
      return { kind: 'point', x: p1.x, y: p1.y };
    }
    // Projection onto the supporting line (as for a line).
    const normSquared = support.a * support.a + support.b * support.b;
    const t = (support.c - (support.a * x + support.b * y)) / normSquared;
    const projX = x + support.a * t;
    const projY = y + support.b * t;
    // Clamp to the segment: project onto p1 → p2 and restrict the
    // parameter to [0, 1], so the foot never leaves the segment.
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const lenSq = dx * dx + dy * dy;
    const s = lenSq === 0 ? 0 : ((projX - p1.x) * dx + (projY - p1.y) * dy) / lenSq;
    const clamped = Math.min(1, Math.max(0, s));
    return { kind: 'point', x: p1.x + dx * clamped, y: p1.y + dy * clamped };
  }
  if (!isLine(object)) {
    throw new TypeError('Foot: expected a line, segment or circle');
  }
  const l = object;
  const normSquared = l.a * l.a + l.b * l.b;
  if (normSquared === 0) {
    throw new Error('Foot: degenerate line');
  }
  // Move (x, y) along the normal (a, b) by the signed distance to the line.
  const t = (l.c - (l.a * x + l.b * y)) / normSquared;
  return { kind: 'point', x: x + l.a * t, y: y + l.b * t };
}

// ---------------------------------------------------------------------------
// Measurements
// ---------------------------------------------------------------------------

/**
 * Distance between two points, the perpendicular distance between a point
 * and a line (argument order does not matter), or — given a single segment
 * — the segment's length (`Distance(s)`), mirroring `Midpoint(s)`.
 */
export function distance(a: unknown, b?: unknown): number {
  if (b === undefined) {
    if (isSegment(a)) {
      return Math.hypot(a.p2.x - a.p1.x, a.p2.y - a.p1.y);
    }
    throw new TypeError('Distance: expected two points, a point and a line, or a segment');
  }
  if (isPoint(a) && isPoint(b)) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }
  if (isPoint(a) && isLine(b)) return distancePointLine(a, b);
  if (isLine(a) && isPoint(b)) return distancePointLine(b, a);
  throw new TypeError('Distance: expected two points, a point and a line, or a segment');
}

/** Perpendicular distance from a point to a line `a·x + b·y = c`. */
export function distancePointLine(p: Point2, l: Line2): number {
  const n = Math.hypot(l.a, l.b);
  if (n === 0) {
    throw new Error('Distance: degenerate line');
  }
  return Math.abs(l.a * p.x + l.b * p.y - l.c) / n;
}

/** Slope of the line through two points; `Infinity` for vertical lines. */
export function slope(p1: unknown, p2: unknown): number {
  const a = expectPoint(p1, 'Slope');
  const b = expectPoint(p2, 'Slope');
  const dx = b.x - a.x;
  if (almostZero(dx)) return Infinity;
  return (b.y - a.y) / dx;
}

/**
 * The angle ∠(p1, vertex, p2) at `vertex`, in **degrees**, in the range
 * [0, 180]: the unsigned angle between the rays `vertex→p1` and
 * `vertex→p2`. Collinear points give 0 or 180; a point coinciding with the
 * vertex is rejected (no angle is defined there).
 */
export function angle(p1: unknown, vertex: unknown, p2: unknown): number {
  const a = expectPoint(p1, 'Angle');
  const v = expectPoint(vertex, 'Angle');
  const b = expectPoint(p2, 'Angle');
  const ux = a.x - v.x;
  const uy = a.y - v.y;
  const wx = b.x - v.x;
  const wy = b.y - v.y;
  if (almostZero(ux) && almostZero(uy)) {
    throw new Error('Angle: the first point must differ from the vertex');
  }
  if (almostZero(wx) && almostZero(wy)) {
    throw new Error('Angle: the second point must differ from the vertex');
  }
  // Unsigned angle between the rays: atan2 of |cross| over dot, which
  // spans exactly [0, π] → [0°, 180°].
  const cross = Math.abs(ux * wy - uy * wx);
  const dot = ux * wx + uy * wy;
  return (Math.atan2(cross, dot) * 180) / Math.PI;
}

/**
 * The area of a region, as a plain (unsigned) number:
 * - `Area(circle)` — the area of a circle, π·r²
 * - `Area(p1, p2, ..., pn)` — the area of the polygon with the given
 *   vertices in order (at least three), via the shoelace formula. The
 *   result is unsigned, so the vertex order (clockwise or counter-
 *   clockwise) does not matter; self-intersecting vertex orders give the
 *   signed-area sum, as always with the shoelace formula.
 *
 * The result depends on the arguments, so it is fully reactive: moving a
 * vertex — or a circle's defining points — updates the area.
 */
export function area(...args: unknown[]): number {
  if (args.length === 1 && isCircle(args[0])) {
    return Math.PI * args[0].radius * args[0].radius;
  }
  if (args.length < 3 || !args.every(isPoint)) {
    throw new TypeError('Area: expected a circle, or three or more points (the polygon vertices)');
  }
  // Shoelace formula: half the absolute sum of the cross products of
  // consecutive vertices (the last wraps around to the first).
  let sum = 0;
  for (let i = 0; i < args.length; i++) {
    const p = args[i] as Point2;
    const q = args[(i + 1) % args.length] as Point2;
    sum += p.x * q.y - q.x * p.y;
  }
  return Math.abs(sum) / 2;
}

// ---------------------------------------------------------------------------
// Transformations
// ---------------------------------------------------------------------------

/**
 * The line through `p` parallel to `l`. Accepts (line | segment, point) or
 * (point, line | segment) argument order; a segment contributes its
 * direction.
 */
export function parallel(lineOrPoint: unknown, pointOrLine: unknown): Line2 {
  const line = supportingLine(lineOrPoint) ?? supportingLine(pointOrLine);
  const point = isPoint(lineOrPoint) ? lineOrPoint : isPoint(pointOrLine) ? pointOrLine : null;
  if (line && point) {
    return parallelThrough(line, point);
  }
  throw lineArgumentError('Parallel', lineOrPoint, pointOrLine);
}

/** A zero-length segment is degenerate; anything else is a wrong argument. */
function lineArgumentError(name: string, a: unknown, b: unknown): Error {
  const message = `${name}: expected a line or segment and a point`;
  const isDegenerate = (isPoint(a) && isSegment(b)) || (isSegment(a) && isPoint(b));
  return isDegenerate ? new Error(message) : new TypeError(message);
}

function parallelThrough(l: Line2, p: Point2): Line2 {
  return { kind: 'line', a: l.a, b: l.b, c: l.a * p.x + l.b * p.y };
}

/**
 * The line through `p` perpendicular to `l`. Accepts (line | segment, point)
 * or (point, line | segment) argument order; a segment contributes its
 * direction.
 */
export function perpendicular(lineOrPoint: unknown, pointOrLine: unknown): Line2 {
  const line = supportingLine(lineOrPoint) ?? supportingLine(pointOrLine);
  const point = isPoint(lineOrPoint) ? lineOrPoint : isPoint(pointOrLine) ? pointOrLine : null;
  if (line && point) {
    return perpendicularThrough(line, point);
  }
  throw lineArgumentError('Perpendicular', lineOrPoint, pointOrLine);
}

/**
 * Interpret a value as a line: a line passes through, a segment contributes
 * the line through its endpoints. Returns null for anything else (and for
 * degenerate zero-length segments, which have no direction).
 */
export function supportingLine(value: unknown): Line2 | null {
  if (isLine(value)) return value;
  if (isSegment(value)) {
    const { p1, p2 } = value;
    // Normal of the line through p1 and p2.
    const a = p1.y - p2.y;
    const b = p2.x - p1.x;
    if (a === 0 && b === 0) return null;
    return { kind: 'line', a, b, c: a * p1.x + b * p1.y };
  }
  return null;
}

function perpendicularThrough(l: Line2, p: Point2): Line2 {
  // Rotate the normal (a, b) by 90°: (-b, a) is normal to the perpendicular.
  const a = -l.b;
  const b = l.a;
  return { kind: 'line', a, b, c: a * p.x + b * p.y };
}

/**
 * The perpendicular projection (foot) of point `p` onto line or segment
 * `l`: the point of `l`'s supporting line nearest to `p`, where the
 * segment from `p` meets the line at a right angle. A segment contributes
 * its supporting line — the projection is *not* clamped to the segment
 * (clamping is the attachment semantics of `Foot`). Accepts either
 * argument order, like `Parallel`/`Perpendicular`.
 */
export function projection(pointOrLine: unknown, lineOrPoint: unknown): Point2 {
  const point = isPoint(pointOrLine) ? pointOrLine : isPoint(lineOrPoint) ? lineOrPoint : null;
  const line = supportingLine(isPoint(pointOrLine) ? lineOrPoint : pointOrLine);
  if (point && line) {
    // Move from the point along the normal direction (a, b) until the
    // line equation a·x + b·y = c is satisfied.
    const t =
      (line.c - line.a * point.x - line.b * point.y) / (line.a * line.a + line.b * line.b);
    return { kind: 'point', x: point.x + t * line.a, y: point.y + t * line.b };
  }
  throw lineArgumentError('Projection', pointOrLine, lineOrPoint);
}

/**
 * The bisector of the angle ∠ABC: the line through the vertex `b` that
 * halves the angle between the rays `b→a` and `b→c`. The bisector
 * direction is the sum of the two unit vectors from the vertex — it
 * vanishes exactly when the points are collinear (opposite unit vectors,
 * a straight angle), which is rejected, as is a vertex coinciding with
 * either arm point.
 */
export function bisector(a: unknown, b: unknown, c: unknown): Line2 {
  const pa = expectPoint(a, 'Bisector');
  const pb = expectPoint(b, 'Bisector');
  const pc = expectPoint(c, 'Bisector');
  const dax = pa.x - pb.x;
  const day = pa.y - pb.y;
  const dcx = pc.x - pb.x;
  const dcy = pc.y - pb.y;
  const la = Math.hypot(dax, day);
  const lc = Math.hypot(dcx, dcy);
  if (la <= EPSILON || lc <= EPSILON) {
    throw new Error('Bisector: the vertex must differ from the two arm points');
  }
  // Sum of the unit vectors from the vertex: the internal bisector's
  // direction. Zero exactly for collinear points (a straight angle).
  const bx = dax / la + dcx / lc;
  const by = day / la + dcy / lc;
  if (almostZero(bx) && almostZero(by)) {
    throw new Error('Bisector: the three points are collinear (a straight angle has no bisector)');
  }
  // A normal to the direction (bx, by) is (-by, bx); the line through the
  // vertex with that normal.
  const na = -by;
  const nb = bx;
  return { kind: 'line', a: na, b: nb, c: na * pb.x + nb * pb.y };
}

/**
 * Rotate the point `p` around `center` by `degrees` — counterclockwise,
 * the mathematical convention (positive angles turn from the positive
 * x-direction towards the positive y-direction; on the canvas, where the
 * y-axis points up, that is counterclockwise on screen).
 *
 * The result depends on the point, the center and the angle, so it is
 * fully reactive: moving the point or the center — or a slider behind the
 * angle — moves the rotated point. `degrees` is the angle in degrees (the
 * same unit `Angle` reports); any finite number works (it is not
 * restricted to a range — 370° is 10°).
 */
export function rotate(p: unknown, center: unknown, degrees: unknown): Point2 {
  const point = expectPoint(p, 'Rotate');
  const c = expectPoint(center, 'Rotate');
  const angle = expectFinite(degrees, 'Rotate: expected two points and an angle in degrees');
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - c.x;
  const dy = point.y - c.y;
  return {
    kind: 'point',
    x: c.x + dx * cos - dy * sin,
    y: c.y + dx * sin + dy * cos,
  };
}

/**
 * The image of the point `p` under the homothety with the given center and
 * ratio: on the line through both, `ratio` times as far from the center, on
 * the other side when the ratio is negative. Any finite ratio works; at 0,
 * which a slider may pass through, the image is the center itself.
 */
export function homothety(p: unknown, center: unknown, ratio: unknown): Point2 {
  const point = expectPoint(p, 'Homothety');
  const c = expectPoint(center, 'Homothety');
  const k = expectFinite(ratio, 'Homothety: expected two points and a ratio');
  return { kind: 'point', x: c.x + k * (point.x - c.x), y: c.y + k * (point.y - c.y) };
}

// ---------------------------------------------------------------------------
// Intersections
// ---------------------------------------------------------------------------

/**
 * Intersection of two lines via Cramer's rule. Returns `null` if the lines
 * are parallel (no unique intersection).
 */
export function intersectLines(l1: Line2, l2: Line2): Point2 | null {
  const det = l1.a * l2.b - l2.a * l1.b;
  if (almostZero(det)) return null;
  return {
    kind: 'point',
    x: (l1.c * l2.b - l2.c * l1.b) / det,
    y: (l1.a * l2.c - l2.a * l1.c) / det,
  };
}

/**
 * Intersection of a line and a circle: 0, 1 (tangent) or 2 points, ordered
 * along the line — for `Line(A, B)`, in the direction from A to B. Unlike an
 * order by angle on the circle, this never jumps while the line or the
 * circle moves, so `Intersection(l, c)[1]` stays the same point.
 */
export function intersectLineCircle(l: Line2, c: Circle2): Point2[] {
  const n = Math.hypot(l.a, l.b);
  if (n === 0) {
    throw new Error('Intersection: degenerate line');
  }
  // Foot of the perpendicular from the center onto the line.
  const s = (l.a * c.center.x + l.b * c.center.y - l.c) / (n * n);
  const foot: Point2 = {
    kind: 'point',
    x: c.center.x - l.a * s,
    y: c.center.y - l.b * s,
  };
  const distSq = ((l.a * c.center.x + l.b * c.center.y - l.c) ** 2) / (n * n);
  const hSq = c.radius * c.radius - distSq;
  if (hSq < -EPSILON) return [];
  const h = Math.sqrt(Math.max(hSq, 0));
  if (h <= EPSILON) return [foot]; // tangent
  // Unit direction vector along the line — from B to A for `Line(A, B)`.
  const ux = -l.b / n;
  const uy = l.a / n;
  return [
    { kind: 'point', x: foot.x + ux * h, y: foot.y + uy * h },
    { kind: 'point', x: foot.x - ux * h, y: foot.y - uy * h },
  ];
}

/**
 * Intersection of two circles: 0, 1 (tangent) or 2 points. Looking from the
 * first center to the second, the first point is on the right and the second
 * on the left — an order that does not jump while the circles move.
 */
export function intersectCircles(c1: Circle2, c2: Circle2): Point2[] {
  const d = distance(c1.center, c2.center);
  const r1 = c1.radius;
  const r2 = c2.radius;
  if (d > r1 + r2 + EPSILON) return []; // too far apart
  if (d < Math.abs(r1 - r2) - EPSILON) return []; // one contains the other
  if (almostZero(d)) return []; // concentric circles
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hSq = r1 * r1 - a * a;
  const h = Math.sqrt(Math.max(hSq, 0));
  const ux = (c2.center.x - c1.center.x) / d;
  const uy = (c2.center.y - c1.center.y) / d;
  const base: Point2 = {
    kind: 'point',
    x: c1.center.x + ux * a,
    y: c1.center.y + uy * a,
  };
  if (h <= EPSILON) return [base]; // tangent
  return [
    { kind: 'point', x: base.x + uy * h, y: base.y - ux * h },
    { kind: 'point', x: base.x - uy * h, y: base.y + ux * h },
  ];
}

/**
 * Tolerance (world units) for "lies on a segment" tests: intersection
 * candidates are computed on the segment's supporting line, so only the
 * along-segment extent needs checking — with a little slack for
 * floating-point noise, endpoints included.
 */
const SEGMENT_TOLERANCE = 1e-9;

/**
 * True if `p` lies on the segment `s` (endpoints included, within
 * {@link SEGMENT_TOLERANCE}).
 */
export function pointOnSegment(p: Point2, s: Segment2): boolean {
  const dx = s.p2.x - s.p1.x;
  const dy = s.p2.y - s.p1.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    // Degenerate segment: only its single point qualifies.
    return almostZero(p.x - s.p1.x) && almostZero(p.y - s.p1.y);
  }
  // Projection parameter along p1 → p2.
  const t = ((p.x - s.p1.x) * dx + (p.y - s.p1.y) * dy) / lenSq;
  if (t < -SEGMENT_TOLERANCE || t > 1 + SEGMENT_TOLERANCE) return false;
  // Perpendicular distance to the supporting line (candidates lie on it up
  // to floating-point noise, but check anyway for direct callers).
  const nx = s.p1.y - s.p2.y;
  const ny = s.p2.x - s.p1.x;
  const norm = Math.hypot(nx, ny);
  if (norm === 0) return true;
  const distance = Math.abs(nx * (p.x - s.p1.x) + ny * (p.y - s.p1.y)) / norm;
  return distance <= SEGMENT_TOLERANCE;
}

/**
 * Intersection of a segment and a line: the point where the line's
 * supporting line meets the *segment*, or `null` when there is none —
 * the lines are parallel, or the meeting point lies outside the segment.
 * A degenerate (zero-length) segment has no supporting line and never
 * intersects.
 */
export function intersectSegmentLine(s: Segment2, l: Line2): Point2 | null {
  const support = supportingLine(s);
  if (!support) return null;
  const p = intersectLines(support, l);
  if (!p) return null;
  return pointOnSegment(p, s) ? p : null;
}

/**
 * Intersection of a segment and a circle: the points where the segment's
 * supporting line meets the circle *and* lie on the segment (0, 1 or 2
 * points) — a segment effectively acts as a line, but only the part of
 * the meeting that falls on the segment counts. The points are ordered from
 * the segment's first endpoint to the second.
 */
export function intersectSegmentCircle(s: Segment2, c: Circle2): Point2[] {
  const support = supportingLine(s);
  if (!support) return [];
  return intersectLineCircle(support, c).filter((p) => pointOnSegment(p, s));
}

/**
 * Intersection of two segments: the point where the supporting lines meet
 * *and* lie on both segments, or `null` when there is none — the segments
 * are parallel (or collinear, where they would overlap along a continuum
 * of points with no unique meeting point), or the meeting point lies off
 * one of the segments. A degenerate (zero-length) segment has no
 * supporting line and never intersects.
 */
export function intersectSegments(s1: Segment2, s2: Segment2): Point2 | null {
  const support1 = supportingLine(s1);
  const support2 = supportingLine(s2);
  if (!support1 || !support2) return null;
  const p = intersectLines(support1, support2);
  if (!p) return null; // parallel (or collinear) supporting lines
  return pointOnSegment(p, s1) && pointOnSegment(p, s2) ? p : null;
}

/**
 * Intersection of two geometric objects.
 *
 * - line ∩ line     → a single {@link Point2}, or `null` for parallel lines
 * - segment ∩ line  → a single {@link Point2}, or `null` when the meeting
 *   point lies outside the segment (the segment acts as a line)
 * - segment ∩ segment → a single {@link Point2}, or `null` when the
 *   segments do not meet (the meeting point must lie on *both*)
 * - line ∩ circle   → {@link Point2}[] (0, 1 or 2 points)
 * - segment ∩ circle → {@link Point2}[] — the points of the supporting
 *   line that lie on the segment (0, 1 or 2 points)
 * - circle ∩ circle → {@link Point2}[] (0, 1 or 2 points)
 *
 * An intersection that does not exist is reported as `null` or an empty
 * list — never as an error: intersections are dynamic, and a construction
 * stays well-defined while its geometry moves through non-intersecting
 * configurations (see the kernel's nonexistent-point semantics).
 *
 * Point lists have an order that is stable while the objects move: along
 * the line or segment for line∩circle, and right before left of the line
 * between the centers for circle∩circle. (tkz-euclide's own first/second
 * point follows another rule; the exporter translates.)
 */
export function intersect(a: unknown, b: unknown): Point2 | Point2[] | null {
  if (isLine(a) && isLine(b)) {
    // Parallel lines have no intersection — null, not an error.
    return intersectLines(a, b);
  }
  if (isSegment(a) && isLine(b)) {
    return intersectSegmentLine(a, b);
  }
  if (isLine(a) && isSegment(b)) {
    return intersectSegmentLine(b, a);
  }
  if (isSegment(a) && isSegment(b)) {
    return intersectSegments(a, b);
  }
  if (isSegment(a) && isCircle(b)) {
    return intersectSegmentCircle(a, b);
  }
  if (isCircle(a) && isSegment(b)) {
    return intersectSegmentCircle(b, a);
  }
  if (isLine(a) && isCircle(b)) {
    return intersectLineCircle(a, b);
  }
  if (isCircle(a) && isLine(b)) {
    return intersectLineCircle(b, a);
  }
  if (isCircle(a) && isCircle(b)) {
    return intersectCircles(a, b);
  }
  throw new TypeError('Intersection: supported for lines, segments and circles');
}

/**
 * The points an indexed `Intersection(a, b)[n]` selects from: like
 * {@link intersect}, but always a list, and a point that lies off a segment
 * leaves a `null` in its place. The other point thus keeps its index when a
 * segment gets too short to reach both.
 */
export function intersectionCandidates(a: unknown, b: unknown): (Point2 | null)[] {
  const [segment, circle] = isSegment(a) ? [a, b] : [b, a];
  if (isSegment(segment) && isCircle(circle)) {
    const support = supportingLine(segment);
    if (!support) return [];
    return intersectLineCircle(support, circle).map((p) => (pointOnSegment(p, segment) ? p : null));
  }
  const result = intersect(a, b);
  return Array.isArray(result) ? result : [result];
}
