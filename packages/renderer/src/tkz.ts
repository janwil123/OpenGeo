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
 * Export of kernel objects as tkz-euclide (LaTeX/TikZ) code — the
 * presentation layer's second output target next to the SVG primitives of
 * `scene.ts`.
 *
 * The exporter tries to reproduce the *construction* with native tkz-euclide
 * commands wherever the kernel definition maps cleanly:
 *
 * | kernel                          | tkz-euclide                                    |
 * | ------------------------------- | ---------------------------------------------- |
 * | `A = Point(x, y)` (free)        | `\tkzDefPoint(x, y){A}`                        |
 * | `M = Midpoint(A, B)`            | `\tkzDefMidPoint(A,B) \tkzGetPoint{M}`         |
 * | `I = Intersection(l1, l2)`      | `\tkzInterLL(A,B)(C,D) \tkzGetPoint{I}`        |
 * | `I = Intersection(l, c)`        | `\tkzInterLC(A,B)(O,P) \tkzGetFirstPoint{I}`   |
 * | `I = Intersection(c1, c2)`      | `\tkzInterCC(A,B)(C,D) \tkzGetFirstPoint{I}`   |
 * | `L = Line(A, B)`                | `\tkzDrawLine(A,B)`                            |
 * | `L = Parallel(L0, P)`           | `\tkzDefLine[parallel=through P](A,B) ...`     |
 * | `L = Perpendicular(L0, P)`      | `\tkzDefLine[perpendicular=through P](A,B)...` |
 * | `s = Segment(A, B)`             | `\tkzDrawSegment(A,B)`                         |
 * | `c = Circle(O, P)`              | `\tkzDrawCircle(O,P)`                          |
 * | `c = Circle(O, r)`              | `\tkzDefCircle[R](O,r) \tkzGetPoint{aux} ...`  |
 *
 * Anything that does not map (bare expressions, indexed references like
 * `I[1]`, unresolvable chains) falls back to computed coordinates: the
 * object's current value is turned into `\tkzDefPoint`/helper points, so the
 * picture is always geometrically correct even when it is not a native
 * tkz construction. Functions and numbers cannot be represented in
 * tkz-euclide (Euclidean constructions only) and are skipped with a comment.
 *
 * All tkz command syntax here was verified against the tkz-euclide v4/v5
 * manual and source (CTAN: graphics/pgf/contrib/tkz-euclide).
 */

import { formatNumber } from 'kernel';
import type { Circle2, GeoObject, Line2, Point2, Segment2 } from 'kernel';

/** Options for {@link toTkzEuclid}. */
export interface TkzOptions {
  /**
   * Wrap the picture in a complete standalone LaTeX document
   * (`\documentclass{standalone}` + `\usepackage{tkz-euclide}`).
   * Default: true. When false, only the `tikzpicture` body is returned,
   * ready to be embedded into an existing document.
   */
  document?: boolean;
  /**
   * Emit `%` comment lines: skipped objects (functions, numbers), the
   * original definition of fallback-exported objects, and empty
   * intersection results. Default: true.
   */
  comments?: boolean;
}

/** A bare kernel label (the parser guarantees this shape). */
const LABEL_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Match a two-argument vocabulary call whose arguments are bare labels,
 * e.g. `Midpoint(A, B)`. Nested calls, indexed references (`I[1]`) and
 * other expressions do not match — those objects take the fallback path.
 */
function callArgs(rhs: string, name: string): [string, string] | null {
  const pattern = new RegExp(
    `^${name}\\s*\\(\\s*([^,()]+?)\\s*,\\s*([^,()]+?)\\s*\\)$`,
  );
  const match = pattern.exec(rhs.trim());
  if (!match) return null;
  const first = match[1].trim();
  const second = match[2].trim();
  if (!LABEL_PATTERN.test(first) || !LABEL_PATTERN.test(second)) return null;
  return [first, second];
}

/**
 * Match a one-argument vocabulary call whose argument is a bare label,
 * e.g. `Midpoint(s)`. Returns the label, or null when the rhs does not
 * match.
 */
function callArg(rhs: string, name: string): string | null {
  const pattern = new RegExp(`^${name}\\s*\\(\\s*([^,()]+?)\\s*\\)$`);
  const match = pattern.exec(rhs.trim());
  if (!match) return null;
  const arg = match[1].trim();
  return LABEL_PATTERN.test(arg) ? arg : null;
}

/** Two points on the line `a·x + b·y = c` (fallback for unbound lines). */
function pointsOnLine(line: Line2): [Point2, Point2] {
  // Parametrize by whichever coordinate the normal does not vanish on.
  // |b| >= |a| implies b != 0 (degenerate lines are rejected upstream);
  // otherwise a != 0. Both branches yield points that satisfy the equation.
  if (Math.abs(line.b) >= Math.abs(line.a)) {
    return [
      { kind: 'point', x: 0, y: line.c / line.b },
      { kind: 'point', x: 1, y: (line.c - line.a) / line.b },
    ];
  }
  return [
    { kind: 'point', x: line.c / line.a, y: 0 },
    { kind: 'point', x: (line.c - line.b) / line.a, y: 1 },
  ];
}

class TkzExporter {
  private readonly byLabel = new Map<string, GeoObject>();
  private readonly taken = new Set<string>();
  private readonly out: string[] = [];
  private readonly pointLabels: string[] = [];
  private auxCount = 0;
  private comments = true;

  constructor(objects: GeoObject[]) {
    for (const object of objects) {
      this.byLabel.set(object.label, object);
      this.taken.add(object.label);
    }
  }

  build(options: TkzOptions = {}): string {
    const { document = true } = options;
    this.comments = options.comments ?? true;
    for (const object of this.byLabel.values()) {
      this.emitObject(object);
    }
    if (this.pointLabels.length > 0) {
      const points = this.pointLabels.join(',');
      this.push(`\\tkzDrawPoints(${points})`);
      this.push(`\\tkzLabelPoints(${points})`);
    }
    const body = this.out.join('\n');
    if (!document) return `${body}\n`;
    return [
      '% Generated by OpenGeo — tkz-euclide export.',
      '% Compile with pdflatex (requires the tkz-euclide package).',
      '\\documentclass[border=10pt]{standalone}',
      '\\usepackage{tkz-euclide}',
      '\\begin{document}',
      '\\begin{tikzpicture}',
      body,
      '\\end{tikzpicture}',
      '\\end{document}',
      '',
    ].join('\n');
  }

  // -------------------------------------------------------------------------
  // Per-kind dispatch
  // -------------------------------------------------------------------------

  private emitObject(object: GeoObject): void {
    // A nonexistent object — a missing intersection point, or something
    // that depends on one — has nothing to export: tkz-euclide cannot
    // define a point that does not exist, so it is skipped with a comment.
    if (object.value === null) {
      this.comment(`${object.definition} — does not exist`);
      return;
    }
    switch (object.kind) {
      case 'point':
        this.emitPoint(object);
        break;
      case 'points':
        this.emitPointList(object);
        break;
      case 'line':
        this.emitLine(object);
        break;
      case 'segment':
        this.emitSegment(object);
        break;
      case 'circle':
        this.emitCircle(object);
        break;
      case 'number':
        this.comment(
          `${object.definition} — numbers are inlined into the drawings that need them`,
        );
        break;
      case 'function':
        this.comment(
          `${object.definition} — functions are not part of tkz-euclide`,
        );
        break;
    }
  }

  private emitPoint(object: GeoObject): void {
    if (object.deps.length === 0) {
      // Free point: current coordinates, explicit label.
      const p = object.value as Point2;
      this.push(`\\tkzDefPoint(${formatNumber(p.x)}, ${formatNumber(p.y)}){${object.label}}`);
    } else {
      const native = this.nativePointDefinition(object);
      if (native) {
        this.push(native);
      } else {
        // Fallback: the point's current position.
        this.comment(object.definition);
        const p = object.value as Point2;
        this.push(
          `\\tkzDefPoint(${formatNumber(p.x)}, ${formatNumber(p.y)}){${object.label}}`,
        );
      }
    }
    this.pointLabels.push(object.label);
  }

  /** Native tkz definition for a dependent point: Midpoint or line∩line. */
  private nativePointDefinition(object: GeoObject): string | null {
    const midpoint = callArgs(object.rhs, 'Midpoint');
    if (midpoint) {
      const [a, b] = midpoint.map((label) => this.byLabel.get(label));
      if (a?.kind === 'point' && b?.kind === 'point') {
        return (
          `\\tkzDefMidPoint(${midpoint[0]},${midpoint[1]}) ` +
          `\\tkzGetPoint{${object.label}}`
        );
      }
      return null;
    }

    // Midpoint of a segment: `Midpoint(s)` where `s = Segment(A, B)` with
    // labeled endpoints — export as the midpoint of those endpoints.
    const segmentArg = callArg(object.rhs, 'Midpoint');
    if (segmentArg !== null) {
      const segment = this.byLabel.get(segmentArg);
      if (segment?.kind === 'segment') {
        const endpoints = callArgs(segment.rhs, 'Segment');
        if (endpoints) {
          const [a, b] = endpoints.map((label) => this.byLabel.get(label));
          if (a?.kind === 'point' && b?.kind === 'point') {
            return (
              `\\tkzDefMidPoint(${endpoints[0]},${endpoints[1]}) ` +
              `\\tkzGetPoint{${object.label}}`
            );
          }
        }
      }
      return null;
    }

    // Indexed intersection point: `F = Intersection(L, c)[1]` — the native
    // construction, with tkz's first/second point matching the index. (A
    // bare `Intersection(a, b)` definition now creates one point object per
    // intersection point, each carrying the indexed form.)
    const indexed = /^Intersection\s*\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)\s*\[(\d)\]$/.exec(
      object.rhs.trim(),
    );
    if (indexed) {
      const first = this.byLabel.get(indexed[1]);
      const second = this.byLabel.get(indexed[2]);
      if (first && second) {
        const getPoint = indexed[3] === '1' ? 'FirstPoint' : 'SecondPoint';
        const lineCircle = this.lineCircleArgs(first, second);
        if (lineCircle) {
          return (
            `\\tkzInterLC(${lineCircle.line[0]},${lineCircle.line[1]})` +
            `(${lineCircle.circle[0]},${lineCircle.circle[1]}) ` +
            `\\tkzGet${getPoint}{${object.label}}`
          );
        }
        const circleCircle = this.circleCircleArgs(first, second);
        if (circleCircle) {
          return (
            `\\tkzInterCC(${circleCircle[0][0]},${circleCircle[0][1]})` +
            `(${circleCircle[1][0]},${circleCircle[1][1]}) ` +
            `\\tkzGet${getPoint}{${object.label}}`
          );
        }
      }
    }

    const intersection = callArgs(object.rhs, 'Intersection');
    if (!intersection) return null;
    const [first, second] = intersection.map((label) => this.byLabel.get(label));
    if (!first || !second) return null;
    if (first.kind === 'line' && second.kind === 'line') {
      const pairA = this.linePointPair(first);
      const pairB = this.linePointPair(second);
      if (!pairA || !pairB) return null;
      return (
        `\\tkzInterLL(${pairA[0]},${pairA[1]})(${pairB[0]},${pairB[1]}) ` +
        `\\tkzGetPoint{${object.label}}`
      );
    }
    return null; // point lists are handled by emitPointList
  }

  private emitPointList(object: GeoObject): void {
    const points = object.value as Point2[];
    if (points.length === 0) {
      this.comment(`${object.definition} — no intersection points`);
      return;
    }
    // Both points of a two-point intersection are exported: the first under
    // the object's label, the second under a derived, unique label. Which
    // point is "first" follows tkz-euclide's own convention for
    // \tkzInterLC/\tkzInterCC (in the app the points are addressed as
    // I[1]/I[2], ordered by angle on the circle).
    const secondLabel = points.length > 1 ? this.uniqueLabel(object.label) : null;

    const native = this.nativeIntersection(object, secondLabel);
    if (native) {
      this.push(native);
    } else {
      this.comment(object.definition);
      this.push(
        `\\tkzDefPoint(${formatNumber(points[0].x)}, ${formatNumber(points[0].y)}){${object.label}}`,
      );
      if (secondLabel) {
        this.push(
          `\\tkzDefPoint(${formatNumber(points[1].x)}, ${formatNumber(points[1].y)}){${secondLabel}}`,
        );
      }
    }
    this.pointLabels.push(object.label);
    if (secondLabel) this.pointLabels.push(secondLabel);
  }

  /**
   * A label for the second point of an intersection: the object's label
   * with a numeric suffix (`I` → `I2`), unique among the kernel's labels.
   */
  private uniqueLabel(label: string): string {
    const used = new Set(this.byLabel.keys());
    let n = 2;
    while (used.has(`${label}${n}`)) n++;
    return `${label}${n}`;
  }

  /** Native tkz for line∩circle / circle∩circle (first point only). */
  private nativeIntersection(object: GeoObject, secondLabel: string | null): string | null {
    const args = callArgs(object.rhs, 'Intersection');
    if (!args) return null;
    const [first, second] = args.map((label) => this.byLabel.get(label));
    if (!first || !second) return null;

    const secondCommand = secondLabel ? ` \\tkzGetSecondPoint{${secondLabel}}` : '';
    const lineCircle = this.lineCircleArgs(first, second);
    if (lineCircle) {
      return (
        `\\tkzInterLC(${lineCircle.line[0]},${lineCircle.line[1]})` +
        `(${lineCircle.circle[0]},${lineCircle.circle[1]}) ` +
        `\\tkzGetFirstPoint{${object.label}}${secondCommand}`
      );
    }
    const circleCircle = this.circleCircleArgs(first, second);
    if (circleCircle) {
      return (
        `\\tkzInterCC(${circleCircle[0][0]},${circleCircle[0][1]})` +
        `(${circleCircle[1][0]},${circleCircle[1][1]}) ` +
        `\\tkzGetFirstPoint{${object.label}}${secondCommand}`
      );
    }
    return null;
  }

  private emitLine(object: GeoObject): void {
    // 1) Line(A, B): draw straight through the two points.
    const pair = this.linePointPair(object);
    if (pair) {
      this.push(`\\tkzDrawLine(${pair[0]},${pair[1]})`);
      return;
    }
    // 2) Parallel/Perpendicular through a point of a resolvable line.
    const derived = this.derivedLineArgs(object);
    if (derived) {
      const aux = this.nextAuxLabel();
      this.push(
        `\\tkzDefLine[${derived.command}=through ${derived.through}]` +
          `(${derived.base[0]},${derived.base[1]}) \\tkzGetPoint{${aux}}`,
      );
      this.push(`\\tkzDrawLine(${derived.through},${aux})`);
      return;
    }
    // 3) Fallback: two computed points on the line.
    this.comment(object.definition);
    const [p1, p2] = pointsOnLine(object.value as Line2);
    const a1 = this.defineAuxPoint(p1);
    const a2 = this.defineAuxPoint(p2);
    this.push(`\\tkzDrawLine(${a1},${a2})`);
  }

  private emitSegment(object: GeoObject): void {
    const args = callArgs(object.rhs, 'Segment');
    if (args) {
      const [a, b] = args.map((label) => this.byLabel.get(label));
      if (a?.kind === 'point' && b?.kind === 'point') {
        this.push(`\\tkzDrawSegment(${args[0]},${args[1]})`);
        return;
      }
    }
    // Fallback: the segment's current endpoints.
    this.comment(object.definition);
    const s = object.value as Segment2;
    const a1 = this.defineAuxPoint(s.p1);
    const a2 = this.defineAuxPoint(s.p2);
    this.push(`\\tkzDrawSegment(${a1},${a2})`);
  }

  private emitCircle(object: GeoObject): void {
    const circle = object.value as Circle2;
    const { center, onCircle } = this.circleRefs(object);
    if (center && onCircle) {
      // Circle through a point: center + point on the circle.
      this.push(`\\tkzDrawCircle(${center},${onCircle})`);
      return;
    }
    // Radius form (or unresolvable center): define a point on the circle at
    // distance r from the center, then draw through it.
    let centerRef = center;
    if (centerRef === null) {
      this.comment(object.definition);
      centerRef = this.defineAuxPoint(circle.center);
    }
    const aux = this.nextAuxLabel();
    this.push(
      `\\tkzDefCircle[R](${centerRef},${formatNumber(circle.radius)}) \\tkzGetPoint{${aux}}`,
    );
    this.push(`\\tkzDrawCircle(${centerRef},${aux})`);
  }

  // -------------------------------------------------------------------------
  // Resolution helpers
  // -------------------------------------------------------------------------

  /**
   * Two point labels on a line object, when its definition is `Line(A, B)`
   * with two point objects. Lines built any other way (Parallel,
   * Perpendicular, bare expressions) return null — their drawings use the
   * derived-line or computed fallback instead.
   */
  private linePointPair(line: GeoObject): [string, string] | null {
    if (line.kind !== 'line') return null;
    const args = callArgs(line.rhs, 'Line');
    if (!args) return null;
    const [a, b] = args.map((label) => this.byLabel.get(label));
    if (a?.kind !== 'point' || b?.kind !== 'point') return null;
    return args;
  }

  /**
   * `Parallel`/`Perpendicular` through a point of a resolvable line, in
   * either argument order — the native tkz `DefLine` construction.
   */
  private derivedLineArgs(
    object: GeoObject,
  ): { command: 'parallel' | 'perpendicular'; through: string; base: [string, string] } | null {
    for (const [name, command] of [
      ['Parallel', 'parallel'],
      ['Perpendicular', 'perpendicular'],
    ] as const) {
      const args = callArgs(object.rhs, name);
      if (!args) continue;
      for (const [lineLabel, pointLabel] of [
        [args[0], args[1]],
        [args[1], args[0]],
      ] as const) {
        const line = this.byLabel.get(lineLabel);
        const point = this.byLabel.get(pointLabel);
        if (line?.kind !== 'line' || point?.kind !== 'point') continue;
        const base = this.linePointPair(line);
        if (!base) continue;
        return { command, through: pointLabel, base };
      }
    }
    return null;
  }

  /** Line + circle arguments as (line point pair, circle center, point on circle). */
  private lineCircleArgs(
    first: GeoObject,
    second: GeoObject,
  ): { line: [string, string]; circle: [string, string] } | null {
    for (const [lineObj, circleObj] of [
      [first, second],
      [second, first],
    ] as const) {
      if (lineObj.kind !== 'line' || circleObj.kind !== 'circle') continue;
      const line = this.linePointPair(lineObj);
      const circle = this.circlePointArgs(circleObj);
      if (line && circle) return { line, circle };
    }
    return null;
  }

  /** Both arguments are circles given as (center, point on circle). */
  private circleCircleArgs(
    first: GeoObject,
    second: GeoObject,
  ): [[string, string], [string, string]] | null {
    if (first.kind !== 'circle' || second.kind !== 'circle') return null;
    const c1 = this.circlePointArgs(first);
    const c2 = this.circlePointArgs(second);
    if (!c1 || !c2) return null;
    return [c1, c2];
  }

  /**
   * Resolved `Circle(center, radiusOrPoint)` arguments: either reference is
   * null when it is not a bare point label (the second argument may be a
   * number literal or a number object — its value is inlined instead).
   */
  private circleRefs(circle: GeoObject): { center: string | null; onCircle: string | null } {
    // Lenient parse: the arguments are arbitrary comma-free tokens, unlike
    // callArgs (only circles accept a numeric second argument).
    const match = /^Circle\s*\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/.exec(circle.rhs.trim());
    if (!match) return { center: null, onCircle: null };
    const center = this.byLabel.get(match[1])?.kind === 'point' ? match[1] : null;
    const onCircle = this.byLabel.get(match[2])?.kind === 'point' ? match[2] : null;
    return { center, onCircle };
  }

  /** `Circle(O, P)` with both arguments being point objects. */
  private circlePointArgs(circle: GeoObject): [string, string] | null {
    if (circle.kind !== 'circle') return null;
    const { center, onCircle } = this.circleRefs(circle);
    if (!center || !onCircle) return null;
    return [center, onCircle];
  }

  // -------------------------------------------------------------------------
  // Output helpers
  // -------------------------------------------------------------------------

  /** A fresh helper-point label that cannot collide with kernel labels. */
  private nextAuxLabel(): string {
    let candidate = `aux${++this.auxCount}`;
    while (this.taken.has(candidate)) {
      candidate = `aux${++this.auxCount}`;
    }
    this.taken.add(candidate);
    return candidate;
  }

  /** Define a helper point at `p` (not drawn or labeled); returns its label. */
  private defineAuxPoint(p: Point2): string {
    const label = this.nextAuxLabel();
    this.push(`\\tkzDefPoint(${formatNumber(p.x)}, ${formatNumber(p.y)}){${label}}`);
    return label;
  }

  private push(text: string): void {
    this.out.push(text);
  }

  private comment(text: string): void {
    if (!this.comments) return;
    this.out.push(`% ${text.replace(/%/g, '\\%')}`);
  }
}

/**
 * Export kernel objects as tkz-euclide code. By default the result is a
 * complete standalone LaTeX document; pass `{ document: false }` for just
 * the `tikzpicture` body.
 */
export function toTkzEuclid(objects: GeoObject[], options: TkzOptions = {}): string {
  return new TkzExporter(objects).build(options);
}