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

import { describe, expect, it } from 'vitest';
import {
  angle,
  area,
  bisector,
  circle,
  circumcenter,
  distance,
  distancePointLine,
  foot,
  intersect,
  intersectCircles,
  intersectLineCircle,
  intersectLines,
  intersectSegmentCircle,
  intersectSegmentLine,
  intersectSegments,
  isCircle,
  isLine,
  isPoint,
  isSegment,
  incenter,
  lineThrough,
  midpoint,
  parallel,
  perpendicular,
  point,
  projection,
  rotate,
  segment,
  slope,
} from './geometry.js';
import type { Circle2, Line2, Point2 } from './types.js';

const A: Point2 = { kind: 'point', x: 0, y: 0 };
const B: Point2 = { kind: 'point', x: 2, y: 2 };

describe('geometry constructors', () => {
  it('creates points and validates coordinates', () => {
    expect(point(1, 2)).toEqual({ kind: 'point', x: 1, y: 2 });
    expect(() => point(NaN, 0)).toThrow(/finite/i);
    expect(() => point(0, Infinity)).toThrow(/finite/i);
  });

  it('creates segments and validates endpoints', () => {
    const s = segment(A, B);
    expect(s.kind).toBe('segment');
    expect(() => segment(A, 42)).toThrow(/point/i);
  });

  it('creates circles from a center and radius', () => {
    const c = circle(A, 3);
    expect(c).toEqual({ kind: 'circle', center: A, radius: 3 });
    expect(() => circle(A, 0)).toThrow(/positive/i);
    expect(() => circle(A, -1)).toThrow(/positive/i);
  });

  it('creates circles from a center and a point on the circle', () => {
    const c = circle(A, { kind: 'point', x: 3, y: 4 });
    expect(c.radius).toBe(5);
    expect(() => circle(A, A)).toThrow(/must differ/i);
  });

  it('validates circle arguments', () => {
    expect(() => circle('nope' as never, 3)).toThrow(/point/i);
    expect(() => circle(A, 'nope' as never)).toThrow(/point/i);
  });

  it('creates the circumcircle of three points', () => {
    // Right triangle (0,0), (2,0), (0,2): center (1,1), radius √2.
    const c = circle(point(0, 0), point(2, 0), point(0, 2));
    expect(c.kind).toBe('circle');
    expect(c.center).toEqual({ kind: 'point', x: 1, y: 1 });
    expect(c.radius).toBeCloseTo(Math.SQRT2);
    // All three points lie on the circle.
    for (const p of [point(0, 0), point(2, 0), point(0, 2)]) {
      expect(distance(c.center, p)).toBeCloseTo(c.radius);
    }
  });

  it('rejects collinear or coincident points and wrong arity', () => {
    expect(() => circle(point(0, 0), point(1, 1), point(2, 2))).toThrow(/collinear/i);
    expect(() => circle(point(0, 0), point(0, 0), point(2, 2))).toThrow(/collinear/i);
    expect(() => circle(point(0, 0))).toThrow(/Circle/i);
    expect(() => circle(point(0, 0), point(1, 1), point(2, 2), point(3, 3))).toThrow(/Circle/i);
  });
});

describe('type guards', () => {
  it('recognizes each geometry kind', () => {
    expect(isPoint(A)).toBe(true);
    expect(isLine({ kind: 'line', a: 1, b: 0, c: 0 })).toBe(true);
    expect(isSegment(segment(A, B))).toBe(true);
    expect(isCircle(circle(A, 1))).toBe(true);
    expect(isPoint({ kind: 'line', a: 1, b: 0, c: 0 })).toBe(false);
    expect(isPoint(null)).toBe(false);
    expect(isPoint({ kind: 'point', x: NaN, y: 0 })).toBe(false);
  });
});

describe('lineThrough', () => {
  it('produces a line whose standard form passes through both points', () => {
    const l = lineThrough(A, B); // y = x  →  1·x - 1·y = 0
    expect(l.a * A.x + l.b * A.y).toBeCloseTo(l.c);
    expect(l.a * B.x + l.b * B.y).toBeCloseTo(l.c);
  });

  it('handles vertical and horizontal lines', () => {
    const vertical = lineThrough({ kind: 'point', x: 1, y: 0 }, { kind: 'point', x: 1, y: 5 });
    expect(vertical.b).toBe(0); // x = 1
    const horizontal = lineThrough({ kind: 'point', x: 0, y: 2 }, { kind: 'point', x: 7, y: 2 });
    expect(horizontal.a).toBe(0); // y = 2
  });

  it('rejects identical points and non-points', () => {
    expect(() => lineThrough(A, A)).toThrow(/distinct/i);
    expect(() => lineThrough(A, 5 as never)).toThrow(/point/i);
  });
});

describe('midpoint', () => {
  it('averages the coordinates', () => {
    expect(midpoint(A, B)).toEqual({ kind: 'point', x: 1, y: 1 });
    expect(midpoint({ kind: 'point', x: -1, y: 3 }, { kind: 'point', x: 1, y: 3 })).toEqual({
      kind: 'point',
      x: 0,
      y: 3,
    });
  });

  it('takes the midpoint of a segment', () => {
    expect(midpoint(segment(A, B))).toEqual({ kind: 'point', x: 1, y: 1 });
  });

  it('rejects anything but a segment or two points', () => {
    expect(() => midpoint(A)).toThrow(/segment/i);
    expect(() => midpoint()).toThrow(/segment/i);
    expect(() => midpoint(A, 5 as never)).toThrow(/point/i);
  });
});

describe('distance', () => {
  it('computes point-point distance', () => {
    expect(distance(A, { kind: 'point', x: 3, y: 4 })).toBe(5);
    expect(distance(A, A)).toBe(0);
  });

  it('computes perpendicular point-line distance (both argument orders)', () => {
    const l: Line2 = { kind: 'line', a: 0, b: 1, c: 2 }; // y = 2
    const p: Point2 = { kind: 'point', x: 5, y: 5 };
    expect(distancePointLine(p, l)).toBe(3);
    expect(distance(p, l)).toBe(3);
    expect(distance(l, p)).toBe(3);
  });

  it('rejects unsupported combinations', () => {
    expect(() => distance(circle(A, 1), circle(A, 2))).toThrow(/point|line/i);
  });

  it('computes the length of a segment', () => {
    const s = { kind: 'segment', p1: A, p2: { kind: 'point', x: 3, y: 4 } };
    expect(distance(s)).toBe(5);
    // The length follows the endpoints.
    expect(distance({ kind: 'segment', p1: A, p2: A })).toBe(0);
    expect(() => distance(5)).toThrow(/two points, a point and a line, or a segment/i);
  });
});

describe('angle', () => {
  const V: Point2 = { kind: 'point', x: 0, y: 0 };

  it('measures a right angle as 90°', () => {
    expect(angle({ kind: 'point', x: 1, y: 0 }, V, { kind: 'point', x: 0, y: 1 })).toBeCloseTo(90);
    // The other arm order gives the same (unsigned) angle.
    expect(angle({ kind: 'point', x: 0, y: 1 }, V, { kind: 'point', x: 1, y: 0 })).toBeCloseTo(90);
  });

  it('measures acute and obtuse angles', () => {
    // 45° between the x-axis and y = x.
    expect(angle({ kind: 'point', x: 1, y: 0 }, V, { kind: 'point', x: 2, y: 2 })).toBeCloseTo(45);
    // 135° between the x-axis and y = -x.
    expect(angle({ kind: 'point', x: 1, y: 0 }, V, { kind: 'point', x: -2, y: 2 })).toBeCloseTo(135);
  });

  it('gives 0 or 180 for collinear points', () => {
    expect(angle({ kind: 'point', x: 1, y: 0 }, V, { kind: 'point', x: 3, y: 0 })).toBeCloseTo(0);
    expect(angle({ kind: 'point', x: 1, y: 0 }, V, { kind: 'point', x: -3, y: 0 })).toBeCloseTo(180);
  });

  it('rejects points coinciding with the vertex', () => {
    expect(() => angle(V, V, { kind: 'point', x: 1, y: 0 })).toThrow(/vertex/i);
    expect(() => angle({ kind: 'point', x: 1, y: 0 }, V, V)).toThrow(/vertex/i);
  });
});

describe('area', () => {
  it('computes the area of a circle (π·r²)', () => {
    expect(area(circle(point(0, 0), 2))).toBeCloseTo(Math.PI * 4);
    expect(area(circle(point(1, 1), point(4, 1)))).toBeCloseTo(Math.PI * 9);
  });

  it('computes the area of a polygon (shoelace, unsigned)', () => {
    // A 3-4-5 right triangle.
    expect(area(A, point(3, 0), point(0, 4))).toBeCloseTo(6);
    // The reversed vertex order gives the same (unsigned) area.
    expect(area(A, point(0, 4), point(3, 0))).toBeCloseTo(6);
    // A 2×3 rectangle.
    expect(area(A, point(2, 0), point(2, 3), point(0, 3))).toBeCloseTo(6);
  });

  it('rejects fewer than three points and non-geometry arguments', () => {
    expect(() => area(A)).toThrow(/circle|points/i);
    expect(() => area(A, B)).toThrow(/circle|points/i);
    expect(() => area(A, B, lineThrough(A, B))).toThrow(/circle|points/i);
  });
});

describe('slope', () => {
  it('computes the slope', () => {
    expect(slope(A, { kind: 'point', x: 2, y: 6 })).toBe(3);
  });

  it('returns Infinity for vertical lines', () => {
    expect(slope({ kind: 'point', x: 1, y: 0 }, { kind: 'point', x: 1, y: 9 })).toBe(Infinity);
  });
});

describe('foot', () => {
  it('projects a point onto the x-axis', () => {
    const xAxis: Line2 = { kind: 'line', a: 0, b: 1, c: 0 }; // y = 0
    expect(foot(xAxis, 3, 5)).toEqual({ kind: 'point', x: 3, y: 0 });
  });

  it('projects onto a diagonal line', () => {
    const diag: Line2 = { kind: 'line', a: 1, b: -1, c: 0 }; // y = x
    const p = foot(diag, 2, 4);
    expect(p.x).toBeCloseTo(3);
    expect(p.y).toBeCloseTo(3);
    // The foot lies on the line: a·x + b·y = c.
    expect(diag.a * p.x + diag.b * p.y).toBeCloseTo(diag.c);
  });

  it('returns the point itself when it already lies on the line', () => {
    const diag: Line2 = { kind: 'line', a: 1, b: -1, c: 0 }; // y = x
    expect(foot(diag, 2.5, 2.5)).toEqual({ kind: 'point', x: 2.5, y: 2.5 });
  });

  it('rejects degenerate lines and non-numeric coordinates', () => {
    const degenerate: Line2 = { kind: 'line', a: 0, b: 0, c: 0 };
    expect(() => foot(degenerate, 1, 2)).toThrow(/degenerate/i);
    expect(() => foot({ kind: 'line', a: 0, b: 1, c: 0 } as never, 1, '2' as never)).toThrow(
      /line, segment or circle and two numbers/i,
    );
  });

  it('projects onto a segment, clamped to its endpoints', () => {
    const s = segment(
      { kind: 'point', x: 0, y: 0 },
      { kind: 'point', x: 4, y: 0 },
    );
    // Above the middle: straight down onto the segment.
    expect(foot(s, 2, 5)).toEqual({ kind: 'point', x: 2, y: 0 });
    // Beyond the right endpoint: clamped to it — the foot never leaves
    // the segment.
    expect(foot(s, 7, 3)).toEqual({ kind: 'point', x: 4, y: 0 });
    // Beyond the left endpoint: clamped to it.
    expect(foot(s, -3, 3)).toEqual({ kind: 'point', x: 0, y: 0 });
  });

  it('projects onto a diagonal segment (clamped at B)', () => {
    // Segment (0, 0) → (2, 2) along y = x.
    const diag = segment(A, B);
    // (1, 0) projects to (0.5, 0.5) — inside the segment.
    const inside = foot(diag, 1, 0);
    expect(inside.x).toBeCloseTo(0.5);
    expect(inside.y).toBeCloseTo(0.5);
    // (5, 0) projects to (2.5, 2.5) — beyond B, clamped to it.
    expect(foot(diag, 5, 0)).toEqual(B);
  });

  it('returns the single point of a degenerate segment', () => {
    expect(foot(segment(A, A), 3, 4)).toEqual(A);
  });

  it('projects a point onto a circle (radial projection)', () => {
    const circle: Circle2 = { kind: 'circle', center: { kind: 'point', x: 0, y: 0 }, radius: 2 };
    // Due east of the center.
    expect(foot(circle, 5, 0)).toEqual({ kind: 'point', x: 2, y: 0 });
    // Due north.
    expect(foot(circle, 0, 5)).toEqual({ kind: 'point', x: 0, y: 2 });
    // Diagonal: the result lies on the circle, along the click direction.
    const p = foot(circle, 3, 4); // 3-4-5 direction
    expect(p.x).toBeCloseTo(2 * 3 / 5);
    expect(p.y).toBeCloseTo(2 * 4 / 5);
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(2);
  });

  it('resolves a click on the circle center deterministically', () => {
    const circle: Circle2 = {
      kind: 'circle',
      center: { kind: 'point', x: 1, y: 1 },
      radius: 3,
    };
    expect(foot(circle, 1, 1)).toEqual({ kind: 'point', x: 4, y: 1 });
  });
});

describe('parallel / perpendicular', () => {
  it('creates a parallel line through a point', () => {
    const l = lineThrough(A, B); // y = x
    const p = parallel(l, { kind: 'point', x: 0, y: 5 });
    // Parallel to y = x through (0, 5): y = x + 5  →  x - y = -5
    expect(p.a).toBe(l.a);
    expect(p.b).toBe(l.b);
    expect(p.a * 0 + p.b * 5).toBeCloseTo(p.c);
    // Argument order does not matter.
    expect(parallel({ kind: 'point', x: 0, y: 5 }, l)).toEqual(p);
  });

  it('creates a perpendicular line through a point', () => {
    const l = lineThrough(A, B); // y = x, slope 1
    const p = perpendicular(l, { kind: 'point', x: 2, y: 0 });
    // Perpendicular to y = x through (2, 0): y = -x + 2  →  x + y = 2
    // Two lines are perpendicular iff their normals are perpendicular.
    expect(l.a * p.a + l.b * p.b).toBeCloseTo(0);
    expect(p.a * 2 + p.b * 0).toBeCloseTo(p.c);
    expect(perpendicular({ kind: 'point', x: 2, y: 0 }, l)).toEqual(p);
  });

  it('rejects unsupported combinations', () => {
    expect(() => parallel(A, B)).toThrow(/line or segment and a point/i);
    expect(() => perpendicular(A, B)).toThrow(/line or segment and a point/i);
  });

  it('accepts a segment as the direction (both argument orders)', () => {
    const s = { kind: 'segment', p1: A, p2: B }; // same direction as lineThrough(A, B)
    const l = lineThrough(A, B);
    const through = { kind: 'point', x: 0, y: 5 };
    // A segment yields exactly the result of its supporting line.
    expect(parallel(s, through)).toEqual(parallel(l, through));
    expect(perpendicular(s, through)).toEqual(perpendicular(l, through));
    // Argument order does not matter.
    expect(parallel(through, s)).toEqual(parallel(l, through));
    expect(perpendicular(through, s)).toEqual(perpendicular(l, through));
  });

  it('rejects a degenerate (zero-length) segment', () => {
    const degenerate = { kind: 'segment', p1: A, p2: A };
    expect(() => parallel(degenerate, { kind: 'point', x: 0, y: 0 })).toThrow(
      /line or segment and a point/i,
    );
  });
});

describe('intersectLines', () => {
  it('finds the intersection of two lines', () => {
    const l1 = lineThrough({ kind: 'point', x: 0, y: 0 }, { kind: 'point', x: 2, y: 2 }); // y = x
    const l2 = lineThrough({ kind: 'point', x: 0, y: 2 }, { kind: 'point', x: 2, y: 0 }); // y = -x + 2
    const p = intersectLines(l1, l2);
    expect(p).not.toBeNull();
    expect(p!.x).toBeCloseTo(1);
    expect(p!.y).toBeCloseTo(1);
  });

  it('returns null for parallel lines', () => {
    const l1: Line2 = { kind: 'line', a: 1, b: -1, c: 0 };
    const l2: Line2 = { kind: 'line', a: 2, b: -2, c: 5 };
    expect(intersectLines(l1, l2)).toBeNull();
  });
});

describe('intersectLineCircle', () => {
  const c: Circle2 = { kind: 'circle', center: { kind: 'point', x: 0, y: 0 }, radius: 1 };

  it('finds two intersection points for a secant', () => {
    const l: Line2 = { kind: 'line', a: 0, b: 1, c: 0 }; // y = 0 through the center
    const pts = intersectLineCircle(l, c);
    expect(pts).toHaveLength(2);
    expect(pts.map((p) => p.x).sort((a, b) => a - b)).toEqual([-1, 1]);
  });

  it('finds one tangent point', () => {
    const l: Line2 = { kind: 'line', a: 0, b: 1, c: 1 }; // y = 1, tangent at (0, 1)
    const pts = intersectLineCircle(l, c);
    expect(pts).toHaveLength(1);
    expect(pts[0].x).toBeCloseTo(0);
    expect(pts[0].y).toBeCloseTo(1);
  });

  it('finds nothing for a missing line', () => {
    const l: Line2 = { kind: 'line', a: 0, b: 1, c: 5 }; // y = 5
    expect(intersectLineCircle(l, c)).toHaveLength(0);
  });

  it('orders the points by angle on the circle (counterclockwise from east)', () => {
    const l: Line2 = { kind: 'line', a: 0, b: 1, c: 0 }; // y = 0 through the center
    const pts = intersectLineCircle(l, c);
    // (1, 0) has angle 0°, (−1, 0) has angle 180° → (1, 0) comes first.
    expect(pts[0]).toEqual({ kind: 'point', x: 1, y: 0 });
    expect(pts[1]).toEqual({ kind: 'point', x: -1, y: 0 });
  });
});

describe('intersectCircles', () => {
  const c1: Circle2 = { kind: 'circle', center: { kind: 'point', x: 0, y: 0 }, radius: 5 };
  const c2: Circle2 = { kind: 'circle', center: { kind: 'point', x: 8, y: 0 }, radius: 5 };

  it('finds two intersection points', () => {
    const pts = intersectCircles(c1, c2);
    expect(pts).toHaveLength(2);
    // Radical line at x = 4, y = ±3
    expect(pts.every((p) => Math.abs(p.x - 4) < 1e-9)).toBe(true);
    expect(pts.map((p) => p.y).sort((a, b) => a - b)).toEqual([-3, 3]);
  });

  it('orders the points by angle on the first circle', () => {
    const pts = intersectCircles(c1, c2);
    // On c1 (center (0,0)): (4, −3) ≈ −36.87°, (4, 3) ≈ +36.87° — the
    // negative angle comes first.
    expect(pts[0].y).toBeCloseTo(-3);
    expect(pts[1].y).toBeCloseTo(3);
  });

  it('finds the tangent point for externally tangent circles', () => {
    const tangent: Circle2 = { kind: 'circle', center: { kind: 'point', x: 10, y: 0 }, radius: 5 };
    const pts = intersectCircles(c1, tangent);
    expect(pts).toHaveLength(1);
    expect(pts[0].x).toBeCloseTo(5);
    expect(pts[0].y).toBeCloseTo(0);
  });

  it('returns nothing for separated or contained circles', () => {
    const far: Circle2 = { kind: 'circle', center: { kind: 'point', x: 20, y: 0 }, radius: 1 };
    expect(intersectCircles(c1, far)).toHaveLength(0);
    const inside: Circle2 = { kind: 'circle', center: { kind: 'point', x: 1, y: 0 }, radius: 1 };
    expect(intersectCircles(c1, inside)).toHaveLength(0);
  });
});

describe('intersect (dispatch)', () => {
  it('returns a single point for line-line', () => {
    const l1 = lineThrough(A, B);
    const l2 = lineThrough({ kind: 'point', x: 0, y: 2 }, { kind: 'point', x: 2, y: 2 });
    const result = intersect(l1, l2);
    expect(isPoint(result)).toBe(true);
  });

  it('returns null for parallel lines', () => {
    const l1: Line2 = { kind: 'line', a: 1, b: 0, c: 0 };
    const l2: Line2 = { kind: 'line', a: 1, b: 0, c: 3 };
    // Parallel lines do not meet — null, not an error: intersections are
    // dynamic, and the kernel records the point as nonexistent.
    expect(intersect(l1, l2)).toBeNull();
  });

  it('returns arrays for line-circle in either order', () => {
    const l: Line2 = { kind: 'line', a: 0, b: 1, c: 0 };
    const c: Circle2 = { kind: 'circle', center: A, radius: 1 };
    expect(intersect(l, c)).toHaveLength(2);
    expect(intersect(c, l)).toHaveLength(2);
  });

  it('handles circle-circle', () => {
    const c1: Circle2 = { kind: 'circle', center: A, radius: 5 };
    const c2: Circle2 = { kind: 'circle', center: { kind: 'point', x: 8, y: 0 }, radius: 5 };
    expect(intersect(c1, c2)).toHaveLength(2);
  });

  it('handles segment-segment', () => {
    // s1 runs along y = 0 from x = 0 to x = 4; s2 crosses it at (2, 0).
    const s1 = segment({ kind: 'point', x: 0, y: 0 }, { kind: 'point', x: 4, y: 0 });
    const s2 = segment({ kind: 'point', x: 2, y: -3 }, { kind: 'point', x: 2, y: 3 });
    const result = intersect(s1, s2);
    expect(isPoint(result)).toBe(true);
    expect((result as Point2).x).toBeCloseTo(2);
    expect((result as Point2).y).toBeCloseTo(0);
  });

  it('rejects unsupported kinds', () => {
    expect(() => intersect(A, B)).toThrow(/lines, segments and circles/i);
  });
});

describe('intersectSegmentLine', () => {
  // Segment (0, 0) → (4, 0) along the x-axis.
  const s = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 0, y: 0 }, p2: { kind: 'point' as const, x: 4, y: 0 } };

  it('finds the point where the line meets the segment', () => {
    const vertical: Line2 = { kind: 'line', a: 1, b: 0, c: 2 }; // x = 2, inside the segment
    const p = intersectSegmentLine(s, vertical);
    expect(p).not.toBeNull();
    expect(p!.x).toBeCloseTo(2);
    expect(p!.y).toBeCloseTo(0);
  });

  it('returns null when the meeting point lies outside the segment', () => {
    const l: Line2 = { kind: 'line', a: 1, b: 0, c: 6 }; // x = 6 — beyond (4, 0)
    expect(intersectSegmentLine(s, l)).toBeNull();
  });

  it('returns null for parallel lines', () => {
    const l: Line2 = { kind: 'line', a: 0, b: 1, c: 3 }; // y = 3 — parallel to the segment
    expect(intersectSegmentLine(s, l)).toBeNull();
  });

  it('includes the endpoints', () => {
    const atEnd: Line2 = { kind: 'line', a: 1, b: 0, c: 4 }; // x = 4 — through (4, 0)
    expect(intersectSegmentLine(s, atEnd)).not.toBeNull();
  });

  it('returns null for a degenerate segment', () => {
    const degenerate = { kind: 'segment' as const, p1: A, p2: A };
    const l: Line2 = { kind: 'line', a: 1, b: 0, c: 0 };
    expect(intersectSegmentLine(degenerate, l)).toBeNull();
  });

  it('is dispatched through intersect in either argument order', () => {
    const l: Line2 = { kind: 'line', a: 1, b: 0, c: 2 };
    expect(intersect(s, l)).not.toBeNull();
    expect(intersect(l, s)).not.toBeNull();
  });
});

describe('intersectSegments', () => {
  // s1 runs along the x-axis from (0, 0) to (4, 0).
  const s1 = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 0, y: 0 }, p2: { kind: 'point' as const, x: 4, y: 0 } };

  it('finds the point where the segments cross', () => {
    const s2 = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 2, y: -3 }, p2: { kind: 'point' as const, x: 2, y: 3 } };
    const p = intersectSegments(s1, s2);
    expect(p).not.toBeNull();
    expect(p!.x).toBeCloseTo(2);
    expect(p!.y).toBeCloseTo(0);
  });

  it('returns null when the meeting point lies outside one of the segments', () => {
    // The supporting lines meet at (2, 0), but s2 stops short of it.
    const s2 = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 2, y: 1 }, p2: { kind: 'point' as const, x: 2, y: 3 } };
    expect(intersectSegments(s1, s2)).toBeNull();
  });

  it('returns null for parallel segments', () => {
    const s2 = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 0, y: 1 }, p2: { kind: 'point' as const, x: 4, y: 1 } };
    expect(intersectSegments(s1, s2)).toBeNull();
  });

  it('returns null for collinear (overlapping) segments — no unique meeting point', () => {
    const s2 = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 2, y: 0 }, p2: { kind: 'point' as const, x: 6, y: 0 } };
    expect(intersectSegments(s1, s2)).toBeNull();
  });

  it('includes the endpoints', () => {
    // s2 ends exactly on s1's endpoint (4, 0).
    const s2 = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 4, y: -3 }, p2: { kind: 'point' as const, x: 4, y: 3 } };
    const p = intersectSegments(s1, s2);
    expect(p).not.toBeNull();
    expect(p!.x).toBeCloseTo(4);
  });

  it('returns null for a degenerate segment', () => {
    const degenerate = { kind: 'segment' as const, p1: A, p2: A };
    const s2 = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 0, y: -3 }, p2: { kind: 'point' as const, x: 0, y: 3 } };
    expect(intersectSegments(degenerate, s2)).toBeNull();
  });

  it('is dispatched through intersect in either argument order', () => {
    const s2 = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 2, y: -3 }, p2: { kind: 'point' as const, x: 2, y: 3 } };
    expect(intersect(s1, s2)).not.toBeNull();
    expect(intersect(s2, s1)).not.toBeNull();
  });
});

describe('intersectSegmentCircle', () => {
  // Unit circle at the origin; the segment (0.5, 0) → (2, 0) starts inside
  // the circle and ends outside it.
  const c: Circle2 = { kind: 'circle', center: A, radius: 1 };
  const s = { kind: 'segment' as const, p1: { kind: 'point' as const, x: 0.5, y: 0 }, p2: { kind: 'point' as const, x: 2, y: 0 } };

  it('finds only the meeting points that lie on the segment', () => {
    // y = 0 meets the circle at (±1, 0); the segment starts at x = 0.5, so
    // only (1, 0) counts.
    const pts = intersectSegmentCircle(s, c);
    expect(pts).toHaveLength(1);
    expect(pts[0].x).toBeCloseTo(1);
    expect(pts[0].y).toBeCloseTo(0);
  });

  it('finds both points for a chord fully inside the segment', () => {
    const wide = { kind: 'segment' as const, p1: { kind: 'point' as const, x: -2, y: 0 }, p2: { kind: 'point' as const, x: 2, y: 0 } };
    const pts = intersectSegmentCircle(wide, c);
    expect(pts).toHaveLength(2);
    // Angle order on the circle: (1, 0) at 0° before (−1, 0) at 180°.
    expect(pts[0].x).toBeCloseTo(1);
    expect(pts[1].x).toBeCloseTo(-1);
  });

  it('finds nothing when the supporting line misses the circle', () => {
    const high = { kind: 'segment' as const, p1: { kind: 'point' as const, x: -2, y: 5 }, p2: { kind: 'point' as const, x: 2, y: 5 } };
    expect(intersectSegmentCircle(high, c)).toHaveLength(0);
  });

  it('finds the tangent point', () => {
    const tangent = { kind: 'segment' as const, p1: { kind: 'point' as const, x: -2, y: 1 }, p2: { kind: 'point' as const, x: 2, y: 1 } };
    const pts = intersectSegmentCircle(tangent, c);
    expect(pts).toHaveLength(1);
    expect(pts[0].x).toBeCloseTo(0);
    expect(pts[0].y).toBeCloseTo(1);
  });

  it('returns nothing for a degenerate segment', () => {
    const degenerate = { kind: 'segment' as const, p1: A, p2: A };
    expect(intersectSegmentCircle(degenerate, c)).toHaveLength(0);
  });

  it('is dispatched through intersect in either argument order', () => {
    expect(intersect(s, c)).toHaveLength(1);
    expect(intersect(c, s)).toHaveLength(1);
  });
});

describe('projection', () => {
  const P: Point2 = { kind: 'point', x: 3, y: 5 };
  const xAxis: Line2 = { kind: 'line', a: 0, b: 1, c: 0 }; // y = 0

  it('projects a point onto a line (foot of the perpendicular)', () => {
    expect(projection(P, xAxis)).toEqual({ kind: 'point', x: 3, y: 0 });
    // Either argument order works, like Parallel/Perpendicular.
    expect(projection(xAxis, P)).toEqual({ kind: 'point', x: 3, y: 0 });
  });

  it('projects onto a diagonal line, perpendicularly', () => {
    const diag: Line2 = { kind: 'line', a: 1, b: -1, c: 0 }; // y = x
    const f = projection({ kind: 'point', x: 2, y: 4 }, diag);
    expect(f.x).toBeCloseTo(3);
    expect(f.y).toBeCloseTo(3);
    // P→F is perpendicular to the line: its dot product with the line's
    // direction (−b, a) = (1, 1) vanishes.
    expect((f.x - 2) * 1 + (f.y - 4) * 1).toBeCloseTo(0);
  });

  it('projects onto the supporting line of a segment without clamping', () => {
    const s = segment(
      { kind: 'point', x: 0, y: 0 },
      { kind: 'point', x: 1, y: 0 },
    );
    // The projection of (5, 2) lands at (5, 0) — outside the segment:
    // clamping is Foot's attachment semantics, not Projection's.
    const f = projection({ kind: 'point', x: 5, y: 2 }, s);
    expect(f.x).toBeCloseTo(5);
    expect(f.y).toBeCloseTo(0);
  });

  it('rejects unsupported combinations', () => {
    expect(() => projection(P, P)).toThrow(/line or segment and a point/i);
  });
});

describe('incenter / circumcenter', () => {
  // The 3-4-5 right triangle: right angle at V1.
  const V1: Point2 = { kind: 'point', x: 0, y: 0 };
  const V2: Point2 = { kind: 'point', x: 4, y: 0 };
  const V3: Point2 = { kind: 'point', x: 0, y: 3 };

  it('places the incenter at the side-weighted vertex average', () => {
    // Sides opposite the vertices: |V2V3| = 5, |V3V1| = 3, |V1V2| = 4.
    // I = (5·(0,0) + 3·(4,0) + 4·(0,3)) / 12 = (1, 1) — the inradius of
    // a 3-4-5 triangle.
    const i = incenter(V1, V2, V3);
    expect(i.x).toBeCloseTo(1);
    expect(i.y).toBeCloseTo(1);
    // Equidistant from all three sides: distance 1 to both legs, and to
    // the hypotenuse 3x + 4y = 12: |3 + 4 − 12| / 5 = 1.
    expect(Math.abs(3 * i.x + 4 * i.y - 12) / 5).toBeCloseTo(1);
  });

  it('places the circumcenter equidistant from the vertices', () => {
    // The circumcenter of a right triangle is the hypotenuse's midpoint.
    const o = circumcenter(V1, V2, V3);
    expect(o.x).toBeCloseTo(2);
    expect(o.y).toBeCloseTo(1.5);
    const d1 = distance(o, V1);
    expect(distance(o, V2)).toBeCloseTo(d1);
    expect(distance(o, V3)).toBeCloseTo(d1);
  });

  it('rejects collinear points', () => {
    const collinear: Point2[] = [
      { kind: 'point', x: 0, y: 0 },
      { kind: 'point', x: 2, y: 0 },
      { kind: 'point', x: 4, y: 0 },
    ];
    expect(() => incenter(collinear[0], collinear[1], collinear[2])).toThrow(/collinear/i);
    expect(() => circumcenter(collinear[0], collinear[1], collinear[2])).toThrow(/collinear/i);
  });
});

describe('bisector', () => {
  const P: Point2 = { kind: 'point', x: 1, y: 0 };
  const V: Point2 = { kind: 'point', x: 0, y: 0 };
  const Q: Point2 = { kind: 'point', x: 0, y: 1 };

  it('halves a right angle at the vertex (bisector of ∠PVQ is y = x)', () => {
    const l = bisector(P, V, Q);
    // The line passes through the vertex V …
    expect(l.a * V.x + l.b * V.y).toBeCloseTo(l.c);
    // … and contains (1, 1) — a point at equal distance from both arms.
    expect(l.a * 1 + l.b * 1).toBeCloseTo(l.c);
    // Swapping the arm points gives the same line.
    expect(bisector(Q, V, P)).toEqual(l);
  });

  it('makes equal angles with the two arms of a general angle', () => {
    const l = bisector({ kind: 'point', x: 4, y: 0 }, V, { kind: 'point', x: 1, y: 3 });
    const d = { x: -l.b, y: l.a }; // a direction of the line
    const dot = (u: Point2, v: { x: number; y: number }) => u.x * v.x + u.y * v.y;
    const norm = (v: { x: number; y: number }) => Math.hypot(v.x, v.y);
    const cosArm1 =
      Math.abs(dot({ kind: 'point', x: 4, y: 0 }, d)) / (4 * norm(d));
    const cosArm2 =
      Math.abs(dot({ kind: 'point', x: 1, y: 3 }, d)) / (Math.hypot(1, 3) * norm(d));
    expect(cosArm1).toBeCloseTo(cosArm2);
  });

  it('rejects collinear points and a vertex on an arm', () => {
    expect(() =>
      bisector({ kind: 'point', x: 1, y: 0 }, V, { kind: 'point', x: -1, y: 0 }),
    ).toThrow(/collinear/i);
    expect(() => bisector(P, V, V)).toThrow(/vertex/i);
  });
});

describe('rotate', () => {
  const O: Point2 = { kind: 'point', x: 0, y: 0 };

  it('rotates counterclockwise around the origin', () => {
    // (1, 0) by 90° → (0, 1).
    const p = rotate({ kind: 'point', x: 1, y: 0 }, O, 90);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1);
  });

  it('rotates around an arbitrary center', () => {
    // (2, 0) by 180° around (1, 0) → (0, 0).
    const p = rotate({ kind: 'point', x: 2, y: 0 }, { kind: 'point', x: 1, y: 0 }, 180);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(0);
  });

  it('keeps the distance to the center', () => {
    const center: Point2 = { kind: 'point', x: 3, y: -2 };
    const p: Point2 = { kind: 'point', x: 5, y: 1 };
    const q = rotate(p, center, 37);
    expect(distance(q, center)).toBeCloseTo(distance(p, center));
  });

  it('handles negative angles and angles beyond a full turn', () => {
    // −90° is the same as 270°.
    const neg = rotate({ kind: 'point', x: 1, y: 0 }, O, -90);
    expect(neg.x).toBeCloseTo(0);
    expect(neg.y).toBeCloseTo(-1);
    // 370° is 10°.
    const wrap = rotate({ kind: 'point', x: 1, y: 0 }, O, 370);
    expect(wrap.x).toBeCloseTo(Math.cos((10 * Math.PI) / 180));
    expect(wrap.y).toBeCloseTo(Math.sin((10 * Math.PI) / 180));
  });

  it('rejects non-point arguments and a non-numeric angle', () => {
    const p: Point2 = { kind: 'point', x: 1, y: 0 };
    expect(() => rotate('p' as never, O, 90)).toThrow(/expected a point/i);
    expect(() => rotate(p, 5 as never, 90)).toThrow(/expected a point/i);
    expect(() => rotate(p, O, '90' as never)).toThrow(/degrees/i);
    expect(() => rotate(p, O, Infinity)).toThrow(/degrees/i);
  });
});