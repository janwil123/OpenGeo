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
 *
 * The base `L0` of `Parallel`/`Perpendicular` may be a line, a segment, or
 * another derived line: the construction is built through the base's
 * endpoint (or helper) points, so it stays a native tkz construction
 * instead of a coordinate dump.
 *
 * Intersections resolve their base lines the same way: `\tkzInterLL` and
 * `\tkzInterLC` take the supporting lines of lines *or* segments (plain,
 * derived or fallback) — the kernel computes intersection points on the
 * supporting lines too, so the exported picture matches the app.
 *
 * Sliders that the drawing uses become macros (`\def\sliderk{2}`) at the top,
 * which angles, ratios, radii and coordinates refer to, in expressions through
 * `\fpeval`. What has no native form is exported with its current coordinates
 * and does not follow them.
 *
 * The `tikzpicture` body is organised in three sections: declarations of
 * the free points, then the declarations of the dependent objects (in
 * topological order), then the drawing commands.
 * | `s = Segment(A, B)`             | collected into one `\tkzDrawSegments(A,B B,C)` |
 * | `c = Circle(O, P)`              | `\tkzDrawCircle(O,P)`                          |
 * | `c = Circle(O, r)`              | `\tkzDefShiftPoint[O](r,0){aux} ...`           |
 * | `c = Circle(A, B, C)`           | `\tkzDefTriangleCenter[circum](A,B,C) ...`     |
 * | `Q = Rotate(A, O, N)`           | `\tkzDefPointBy[rotation= center O angle N](A) ...` |
 * | `Q = Homothety(A, O, k)`        | `\tkzDefPointBy[homothety= center O ratio k](A) ...` |
 * | `L = Bisector(A, B, C)`         | `\tkzDefTriangleCenter[in](A,B,C) ...` + `\tkzDrawLine(B,aux)` |
 * | `I = Incenter(A, B, C)`         | `\tkzDefTriangleCenter[in](A,B,C) \tkzGetPoint{I}` |
 * | `O = Circumcenter(A, B, C)`     | `\tkzDefTriangleCenter[circum](A,B,C) \tkzGetPoint{O}` |
 * | `α = Angle(A, B, C)`            | `\tkzDrawArc[R with nodes](B,r)(A,C)` + `\tkzLabelAngle(A,B,C){...}`, or `\tkzMarkRightAngle(A,B,C)` |
 * | `F = Projection(P, L)`          | `\tkzDefPointBy[projection=onto A--B](P) \tkzGetPoint{F}` |
 *
 * Multi-point intersections bind `\tkzGetFirstPoint`/`\tkzGetSecondPoint`
 * following tkz-euclide's own point order — verified empirically against
 * the bundled tkz-euclide and the manual's §19.2.5/§19.3.3 — not the
 * kernel's order. The two disagree in many
 * configurations, so a positional binding would label the compiled
 * drawing's points differently from the canvas.
 *
 * Point labels follow the canvas placement. Untouched labels keep
 * tkz-euclide's default (`below`, one bulk `\tkzLabelPoints`); a label
 * the user dragged on the canvas is exported as a TikZ node at the
 * drag's offset from the point, in pt — `\node[label style] at
 * ($(P)+(Xpt,Ypt)$) {$P$};`. The offset is the user's drag (not the total
 * on-canvas position), converted world-faithfully at the current viewport
 * scale (`viewportScale` option), so the label moves exactly as far as the
 * canvas drag says, relative to the geometry, and the pt values can be
 * fine-tuned by editing the generated source. The anchor stays `label
 * style`'s default (below): a fixed anchor keeps the placement
 * linear in the drag — snapping between direction keywords would make the
 * label jump as the drag direction crosses a sector boundary.
 *
 * Anything that does not map (bare expressions, indexed references like
 * `I[1]`, unresolvable chains) falls back to computed coordinates: the
 * object's current value is turned into `\tkzDefPoint`/helper points, so the
 * picture is always geometrically correct even when it is not a native
 * tkz construction. Functions and other numbers cannot be represented in
 * tkz-euclide (Euclidean constructions only) and are skipped with a comment.
 *
 * All tkz command syntax here was verified against the tkz-euclide v4/v5
 * manual and source (CTAN: graphics/pgf/contrib/tkz-euclide).
 */

import {
  formatMeasurement,
  formatNumber,
  inDependencyOrder,
  incenter,
  intersectCircles,
  intersectLineCircle,
  isPoint,
  supportingLine,
} from 'kernel';
import type { Circle2, GeoObject, Line2, Point2, Segment2 } from 'kernel';
import {
  RIGHT_ANGLE_DOT_RADIUS_PX,
  angleMarkOf,
  type AngleMark,
  type RightAngleStyle,
} from './angleMark.js';

import { labelToLatex } from './latex.js';
import { labelTextToLatex } from './labelText.js';
import { LINE_WIDTH_FORMS, tkzLineOptions } from './lineStyle.js';
import { readNumber, sliderMacro, type TexNumber } from './numberExpression.js';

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
  /**
   * The canvas viewport scale (px per world unit) used to convert the
   * size of angle marks and dragged-label offsets from screen pixels: the
   * offset is world-faithful at that scale — the compiled label sits
   * where the canvas label sits, relative to the geometry. Default: 50,
   * the app's default canvas zoom.
   */
  viewportScale?: number;
  /** Number of decimal places for angle values. Default: 2. */
  measurementPrecision?: number;
  /** How right angles are marked. Default: `square`. */
  rightAngleStyle?: RightAngleStyle;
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
 * Match a three-argument vocabulary call whose first two arguments are bare
 * labels and whose third is any comma/parenthesis-free token, e.g.
 * `Rotate(A, O, 90)` or `Rotate(A, O, α)`. Returns the three tokens, or
 * null when the rhs does not match.
 */
function callArgs3(rhs: string, name: string): [string, string, string] | null {
  const pattern = new RegExp(
    `^${name}\\s*\\(\\s*([^,()]+?)\\s*,\\s*([^,()]+?)\\s*,\\s*([^,()]+?)\\s*\\)$`,
  );
  const match = pattern.exec(rhs.trim());
  if (!match) return null;
  const first = match[1].trim();
  const second = match[2].trim();
  const third = match[3].trim();
  if (!LABEL_PATTERN.test(first) || !LABEL_PATTERN.test(second)) return null;
  return [first, second, third];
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

/** The ratio of the homothety that takes `point` to `image`; null if any does. */
function homothetyRatio(point: Point2, center: Point2, image: Point2): string | null {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const square = dx * dx + dy * dy;
  if (square === 0) return null;
  const ratio = ((image.x - center.x) * dx + (image.y - center.y) * dy) / square;
  return String(Number(ratio.toFixed(6)));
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

/**
 * LaTeX points per TikZ unit: the picture is drawn at the default
 * scale, so one unit is one centimetre — 28.3465pt. Dragged-label
 * offsets are converted world-faithfully: a canvas offset of N px at
 * viewport scale S (px per world unit) spans N/S world units — the same
 * distance the label sits at on the canvas — which is N/S × 28.3465 pt
 * in the figure.
 */
const PT_PER_UNIT = 28.3465;

/**
 * Fallback viewport scale (px per world unit) when the caller supplies
 * none: the app's default canvas zoom (`DEFAULT_VIEWPORT.scale` in the
 * UI's Canvas component).
 */
const DEFAULT_VIEWPORT_SCALE = 50;

/**
 * A length in LaTeX points, for the tkz label offsets: rounded to two
 * decimals, trailing zeros trimmed, negative zero normalised.
 */
function formatPt(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const text = Object.is(rounded, -0) ? '0' : String(rounded);
  return `${text}pt`;
}

/**
 * tkz-euclide's "first point" among two kernel-ordered intersection
 * points — the one `\tkzGetFirstPoint` binds. The convention was
 * verified empirically against the tkz-euclide in the bundle (the
 * manual's §19.2.5/§19.3.3 describe it in prose; compiled figures
 * settle it): at each intersection X, measure the counterclockwise
 * angle in [0°, 360°) from the ray X→R1 to the ray X→R2 — the first
 * point is the X with the smaller angle. The kernel's order is a
 * different one (see geometry.ts).
 */
function tkzFirstIndex(points: Point2[], r1: Point2, r2: Point2): number {
  const angleAt = (p: Point2): number => {
    const a1 = Math.atan2(r1.y - p.y, r1.x - p.x);
    const a2 = Math.atan2(r2.y - p.y, r2.x - p.x);
    const t = a2 - a1;
    return t < 0 ? t + 2 * Math.PI : t;
  };
  return angleAt(points[0]) <= angleAt(points[1]) ? 0 : 1;
}

/**
 * True when a line passes (almost) through the circle's centre. At both
 * intersections the rays that {@link tkzFirstIndex} compares then coincide
 * or are opposite, and TeX's rounding decides which point tkz calls first:
 * in compiled samples about 4 % came out the other way round.
 */
function isThroughCentre(line: Line2, circle: Circle2): boolean {
  const { x, y } = circle.center;
  const distance = Math.abs(line.a * x + line.b * y - line.c) / Math.hypot(line.a, line.b);
  return distance < 1e-3 * circle.radius;
}

/**
 * Circle-circle: tkz's first point — R1/R2 are the two centres in the
 * order emitted. No degenerate case: coincident centres have no
 * intersection, and collinear centres with an intersection means a
 * tangent — a single point, which never reaches here.
 */
function tkzCircleCircleFirst(points: Point2[], c1: Point2, c2: Point2): number {
  return tkzFirstIndex(points, c1, c2);
}

/** Which of tkz-euclide's two points `p` is, given the pair and its first. */
function tkzGetCommand(p: Point2, points: Point2[], first: number): string {
  if (points.length !== 2) return '\\tkzGetFirstPoint'; // tangent: both are equal
  const distance = (q: Point2): number => Math.hypot(p.x - q.x, p.y - q.y);
  const index = distance(points[0]) <= distance(points[1]) ? 0 : 1;
  return index === first ? '\\tkzGetFirstPoint' : '\\tkzGetSecondPoint';
}

/** A length in cm (the TikZ unit), to four significant digits. */
function formatCm(value: number): string {
  return String(Number(value.toPrecision(4)));
}

/** Angles below this (radians) get no arc: TeX's rounding may turn it into a full circle. */
const MIN_ARC_SWEEP = 1e-3;

class TkzExporter {
  private readonly byLabel = new Map<string, GeoObject>();
  private readonly taken = new Set<string>();
  /** Declarations of the free points — the first section of the body. */
  private readonly freeDefs: string[] = [];
  /** Declarations of the dependent objects — the second section. */
  private readonly depDefs: string[] = [];
  /** Drawing commands — the third section. */
  private readonly draws: string[] = [];
  /**
   * Segment endpoint pairs, collected while emitting and flushed into a
   * single `\tkzDrawSegments(A,B C,D)` command (tkz-euclide's plural
   * form — space-separated pairs) per line style instead of one
   * `\tkzDrawSegment` per object.
   */
  private readonly segmentPairs: { pair: [string, string]; options: string }[] = [];
  /**
   * The point labels to emit, in point order: a `null` offset for an
   * untouched label (the bulk `\tkzLabelPoints` default — below),
   * otherwise the pt offset of the label the user dragged on the canvas
   * (the drag, converted world-faithfully at the viewport scale).
   */
  private readonly pointLabels: {
    label: string;
    offset: { dxPt: number; dyPt: number } | null;
  }[] = [];
  /**
   * The two point labels each line/segment drawing is built through in the
   * tkz output (endpoints of `Line(A, B)`/`Segment(A, B)`, or the points a
   * derived/fallback drawing uses). Filled while emitting; topological
   * order guarantees dependencies are recorded before the objects that use
   * them — e.g. a perpendicular built on a parallel line.
   */
  private readonly lineRefs = new Map<string, [string, string]>();
  /**
   * Coordinates of the helper points this export defines (fallback
   * points); kernel points are looked up by label via {@link pointAt}.
   */
  private readonly pointCoords = new Map<string, Point2>();
  /** The TeX macros of the sliders that the drawing uses, by label. */
  private readonly sliderMacros = new Map<string, string>();
  private auxCount = 0;
  private comments = true;
  /** Pt per canvas px for dragged-label offsets (from the viewport scale). */
  private labelPtPerPx = PT_PER_UNIT / DEFAULT_VIEWPORT_SCALE;
  /** Cm per canvas px for angle marks (from the viewport scale). */
  private cmPerPx = 1 / DEFAULT_VIEWPORT_SCALE;
  private measurementPrecision: number | undefined;
  private rightAngleStyle: RightAngleStyle = 'square';

  constructor(objects: GeoObject[]) {
    for (const object of inDependencyOrder(objects)) {
      this.byLabel.set(object.label, object);
      this.taken.add(object.label);
    }
  }

  build(options: TkzOptions = {}): string {
    const { document = true } = options;
    this.comments = options.comments ?? true;
    const scale =
      options.viewportScale !== undefined &&
      Number.isFinite(options.viewportScale) &&
      options.viewportScale > 0
        ? options.viewportScale
        : DEFAULT_VIEWPORT_SCALE;
    this.labelPtPerPx = PT_PER_UNIT / scale;
    this.cmPerPx = 1 / scale;
    this.measurementPrecision = options.measurementPrecision;
    this.rightAngleStyle = options.rightAngleStyle ?? 'square';
    for (const object of this.byLabel.values()) {
      const drawn = [this.draws, this.segmentPairs, this.pointLabels];
      const before = drawn.map((list) => list.length);
      this.emitObject(object);
      // A hidden object is defined, because others may be built on it, but
      // neither drawn nor labelled.
      if (object.hidden) drawn.forEach((list, i) => list.splice(before[i]));
    }
    for (const options of new Set(this.segmentPairs.map((segment) => segment.options))) {
      const list = this.segmentPairs
        .filter((segment) => segment.options === options)
        .map(({ pair: [a, b] }) => `${a},${b}`)
        .join(' ');
      this.pushDraw(`\\tkzDrawSegments${options}(${list})`);
    }
    if (this.pointLabels.length > 0) {
      const points = this.pointLabels.map((entry) => entry.label).join(',');
      this.pushDraw(`\\tkzDrawPoints(${points})`);
      // Untouched labels share tkz's default placement (below) and
      // stay in one bulk command; dragged labels are placed individually,
      // at their drag offset from the point, in pt.
      const bulk = this.pointLabels
        .filter((entry) => entry.offset === null)
        .map((entry) => entry.label)
        .join(',');
      if (bulk !== '') this.pushDraw(`\\tkzLabelPoints(${bulk})`);
      for (const entry of this.pointLabels) {
        if (entry.offset !== null) {
          this.pushDraw(this.draggedLabelCommand(entry.label, entry.offset));
        }
      }
    }
    const body = [...this.sliderDefs(), ...this.freeDefs, ...this.depDefs, ...this.draws].join('\n');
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

  /** The sliders the drawing uses, as macros that can be edited by hand. */
  private sliderDefs(): string[] {
    return [...this.sliderMacros].map(([label, macro]) => {
      const { value, slider } = this.byLabel.get(label) as GeoObject;
      const range = slider && `${formatNumber(slider.min)} to ${formatNumber(slider.max)}`;
      const note = this.comments ? ` % slider ${label}, ${range}` : '';
      return `\\def${macro}{${formatNumber(value as number)}}${note}`;
    });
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
      case 'number': {
        const mark = angleMarkOf(object, this.byLabel);
        if (mark) {
          this.emitAngleMark(object, mark);
          break;
        }
        // Sliders are declared at the end, when it is known if they are used.
        if (object.slider) break;
        this.comment(
          `${object.definition} — numbers are inlined into the drawings that need them`,
        );
        break;
      }
      case 'function':
        this.comment(
          `${object.definition} — functions are not part of tkz-euclide`,
        );
        break;
    }
  }

  /** An angle measurement's mark and label, the same as on the canvas. */
  private emitAngleMark(object: GeoObject, mark: AngleMark): void {
    const points = `(${mark.labels.join(',')})`;
    const [from, vertex, to] = mark.labels;
    const cm = (px: number): string => formatCm(px * this.cmPerPx);
    const hasArc = mark.sweep > MIN_ARC_SWEEP;
    // These commands do not use tkz-euclide's line style.
    const width = object.lineStyle?.width ? [] : [`line width=${LINE_WIDTH_FORMS.normal.pt}pt`];
    if (mark.hasRightAngleSymbol) {
      const shape =
        this.rightAngleStyle === 'arc-dot'
          ? [
              'german',
              `size=${cm(mark.arcs[0])}`,
              `dotsize=${cm(2 * RIGHT_ANGLE_DOT_RADIUS_PX)}cm`,
            ]
          : [`size=${cm(mark.squareSide)}`];
      shape.push(...width);
      this.pushDraw(`\\tkzMarkRightAngle${tkzLineOptions(object, ...shape)}${points}`);
    } else if (hasArc) {
      // Not `\tkzMarkAngle`: it always decorates the arc, and TeX's
      // arithmetic overflows in that when the arc is short.
      // tkz-euclide's own arcs are gray and thin.
      const color = object.lineStyle?.color ? [] : ['color=black'];
      const options = tkzLineOptions(object, 'R with nodes', ...width, ...color);
      for (const radius of mark.arcs) {
        this.pushDraw(`\\tkzDrawArc${options}(${vertex},${cm(radius)})(${from},${to})`);
      }
      if (mark.ticks.length > 0) {
        const [inner, outer] = mark.tickSpan.map(cm);
        const lines = mark.ticks.map((direction) => {
          const degrees = formatCm((direction * 180) / Math.PI);
          return `(${degrees}:${inner}) -- (${degrees}:${outer})`;
        });
        const options = tkzLineOptions(
          object,
          `shift={(${vertex})}`,
          ...width,
        );
        this.pushDraw(`\\draw${options} ${lines.join(' ')};`);
      }
    }
    if (mark.label === null) return;

    const latex =
      mark.label === 'text'
        ? labelTextToLatex(object.angleStyle?.text ?? '')
        : mark.label === 'name'
          ? labelToLatex(object.label)
          : formatMeasurement(object, this.measurementPrecision).replace('°', '^{\\circ}');
    const text = `{$${latex}$}`;
    // The text does not scale with the zoom, so neither does the gap that
    // keeps it off the arc.
    const distance = mark.labelRadius * this.cmPerPx + mark.labelGap / DEFAULT_VIEWPORT_SCALE;
    const drag = object.labelOffset;
    if (!drag && hasArc) {
      this.pushDraw(`\\tkzLabelAngle[dist=${formatCm(distance)}]${points}${text}`);
      return;
    }
    const bisector = mark.start + mark.sweep / 2;
    const dx = PT_PER_UNIT * distance * Math.cos(bisector) + (drag?.dx ?? 0) * this.labelPtPerPx;
    const dy = PT_PER_UNIT * distance * Math.sin(bisector) - (drag?.dy ?? 0) * this.labelPtPerPx;
    this.pushDraw(
      `\\node[label angle style] at ($(${vertex})+(${formatPt(dx)},${formatPt(dy)})$) ${text};`,
    );
  }

  /**
   * The drawing command for a label the user dragged on the canvas: a
   * TikZ node at the drag's offset from the point, in pt. The anchor
   * stays `label style`'s default (below) — the same as an untouched
   * label — so the placement is linear in the drag (no snapping between
   * directions) and the colour and font match the bulk-labelled
   * ones. The position is a calc expression (`($(P)+(Xpt,Ypt)$)` —
   * tkz-euclide loads the calc library), so the offsets can be
   * fine-tuned by editing the generated source.
   */
  private draggedLabelCommand(
    label: string,
    offset: { dxPt: number; dyPt: number },
  ): string {
    const position =
      offset.dxPt === 0 && offset.dyPt === 0
        ? `(${label})`
        : `($(${label})+(${formatPt(offset.dxPt)},${formatPt(offset.dyPt)})$)`;
    return `\\node[label style] at ${position} {$${labelToLatex(label)}$};`;
  }

  /**
   * Record a point's label for the drawing section: an untouched label
   * joins the bulk `\tkzLabelPoints`; a label the user dragged on the
   * canvas gets its own command at the drag's pt
   * offset — the drag from the default spot (not the total on-canvas
   * position), converted world-faithfully at the viewport scale this
   * export runs with. Using just the drag keeps the offset continuous
   * with the untouched default (a zero drag lands on the point) and
   * linear in the user's adjustment. The label text is set in math mode,
   * exactly as `\tkzLabelPoints` renders it.
   */
  private addPointLabel(object: GeoObject, label: string): void {
    let offset: { dxPt: number; dyPt: number } | null = null;
    if (object.labelOffset) {
      offset = {
        dxPt: object.labelOffset.dx * this.labelPtPerPx,
        // screen y down → figure y up: the vertical offset flips sign
        dyPt: -object.labelOffset.dy * this.labelPtPerPx,
      };
    }
    // `\tkzLabelPoints` prints the name as it is; one that LaTeX would not
    // understand (`α`, `A_12`) gets a label of its own at the same place.
    if (!offset && labelToLatex(label) !== label) offset = { dxPt: 0, dyPt: 0 };
    this.pointLabels.push({ label, offset });
  }

  private emitPoint(object: GeoObject): void {
    if (object.deps.length === 0) {
      // Free point: current coordinates, explicit label.
      const p = object.value as Point2;
      this.pushFree(`\\tkzDefPoint(${formatNumber(p.x)}, ${formatNumber(p.y)}){${object.label}}`);
    } else {
      const native = this.nativePointDefinition(object);
      if (native) {
        for (const line of native) this.pushDef(line);
      } else {
        // Fallback: the point's current position.
        this.comment(object.definition);
        const p = object.value as Point2;
        this.pushDef(
          `\\tkzDefPoint(${formatNumber(p.x)}, ${formatNumber(p.y)}){${object.label}}`,
        );
      }
    }
    this.addPointLabel(object, object.label);
  }

  /**
   * Native tkz definitions for a dependent point (one line, or two for a
   * projection), or null when the definition does not map to a native
   * construction and the point takes the computed-coordinate fallback.
   */
  private nativePointDefinition(object: GeoObject): string[] | null {
    const midpoint = callArgs(object.rhs, 'Midpoint');
    if (midpoint) {
      const [a, b] = midpoint.map((label) => this.byLabel.get(label));
      if (a?.kind === 'point' && b?.kind === 'point') {
        return [
          `\\tkzDefMidPoint(${midpoint[0]},${midpoint[1]}) ` +
            `\\tkzGetPoint{${object.label}}`,
        ];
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
            return [
              `\\tkzDefMidPoint(${endpoints[0]},${endpoints[1]}) ` +
                `\\tkzGetPoint{${object.label}}`,
            ];
          }
        }
      }
      return null;
    }

    // Rotate(A, O, N) and Homothety(A, O, k): native transformations around
    // the center point, with a slider's macro in the angle or ratio.
    for (const [name, key, unit] of [
      ['Rotate', 'rotation', 'angle'],
      ['Homothety', 'homothety', 'ratio'],
    ] as const) {
      const call = new RegExp(`^${name}\\s*\\(([^,()]+),([^,()]+),(.+)\\)$`, 's').exec(object.rhs.trim());
      if (!call) continue;
      const [pointLabel, centerLabel] = [call[1].trim(), call[2].trim()];
      const point = this.byLabel.get(pointLabel);
      const center = this.byLabel.get(centerLabel);
      if (point?.kind !== 'point' || center?.kind !== 'point') return null;
      let amount = this.numberArg(call[3]);
      if (
        amount === null &&
        name === 'Homothety' &&
        isPoint(point.value) &&
        isPoint(center.value) &&
        isPoint(object.value)
      ) {
        // A ratio TeX cannot compute, such as one of distances.
        amount = homothetyRatio(point.value, center.value, object.value);
      }
      if (amount === null) return null;
      return [
        `\\tkzDefPointBy[${key}= center ${centerLabel} ${unit} ${amount}](${pointLabel}) ` +
          `\\tkzGetPoint{${object.label}}`,
      ];
    }

    // Point(k, 2k): coordinates that follow a slider.
    const coordinates = /^Point\s*\(([^,]+),([^,]+)\)$/.exec(object.rhs.trim());
    if (coordinates) {
      const [x, y] = coordinates.slice(1).map((text) => this.readNumber(text));
      if (!x || !y || !(x.isParametric || y.isParametric)) return null;
      return [`\\tkzDefPoint(${this.writeNumber(x)}, ${this.writeNumber(y)}){${object.label}}`];
    }

    // Incenter/Circumcenter(A, B, C): the native triangle-center
    // constructions — both are \tkzDefTriangleCenter variants.
    // The pgfkeys names are `in` and `circum` (there is no `incenter`
    // key — verified against the tkz-euclide source).
    for (const [name, center] of [
      ['Incenter', 'in'],
      ['Circumcenter', 'circum'],
    ] as const) {
      const args = callArgs3(object.rhs, name);
      if (!args) continue;
      const [a, b, c] = args;
      if (
        this.byLabel.get(a)?.kind !== 'point' ||
        this.byLabel.get(b)?.kind !== 'point' ||
        this.byLabel.get(c)?.kind !== 'point'
      ) {
        continue;
      }
      return [
        `\\tkzDefTriangleCenter[${center}](${a},${b},${c}) ` +
          `\\tkzGetPoint{${object.label}}`,
      ];
    }

    // Projection(P, L): the foot of the perpendicular from P onto L's
    // supporting line — tkz-euclide's direct projection transformation,
    // `projection=onto X--Y` projecting onto the line through X and Y.
    const projection = callArgs(object.rhs, 'Projection');
    if (projection) {
      for (const [pointLabel, lineLabel] of [
        [projection[0], projection[1]],
        [projection[1], projection[0]],
      ] as const) {
        const point = this.byLabel.get(pointLabel);
        const line = this.byLabel.get(lineLabel);
        if (point?.kind !== 'point' || !line || !this.isLineKind(line)) continue;
        const base = this.lineRefsOf(lineLabel);
        if (!base) continue;
        return [
          `\\tkzDefPointBy[projection=onto ${base[0]}--${base[1]}](${pointLabel}) ` +
            `\\tkzGetPoint{${object.label}}`,
        ];
      }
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
        const native = this.circleIntersection(first, second);
        if (native) {
          const get = tkzGetCommand(object.value as Point2, native.points, native.first);
          return [`${native.command} ${get}{${object.label}}`];
        }
      }
    }

    const intersection = callArgs(object.rhs, 'Intersection');
    if (!intersection) return null;
    const [first, second] = intersection.map((label) => this.byLabel.get(label));
    if (!first || !second) return null;
    if (this.isLineKind(first) && this.isLineKind(second)) {
      const pairA = this.lineRefsOf(first.label);
      const pairB = this.lineRefsOf(second.label);
      if (!pairA || !pairB) return null;
      return [
        `\\tkzInterLL(${pairA[0]},${pairA[1]})(${pairB[0]},${pairB[1]}) ` +
          `\\tkzGetPoint{${object.label}}`,
      ];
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
      this.pushDef(native);
    } else {
      this.comment(object.definition);
      this.pushDef(
        `\\tkzDefPoint(${formatNumber(points[0].x)}, ${formatNumber(points[0].y)}){${object.label}}`,
      );
      this.pointCoords.set(object.label, points[0]);
      if (secondLabel) {
        this.pushDef(
          `\\tkzDefPoint(${formatNumber(points[1].x)}, ${formatNumber(points[1].y)}){${secondLabel}}`,
        );
        this.pointCoords.set(secondLabel, points[1]);
      }
    }
    this.addPointLabel(object, object.label);
    if (secondLabel) this.addPointLabel(object, secondLabel);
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

  /** Native tkz for a line∩circle / circle∩circle point list. */
  private nativeIntersection(object: GeoObject, secondLabel: string | null): string | null {
    const args = callArgs(object.rhs, 'Intersection');
    if (!args) return null;
    const [a, b] = args.map((label) => this.byLabel.get(label));
    const native = a && b ? this.circleIntersection(a, b) : null;
    if (!native) return null;
    const labels = secondLabel ? [object.label, secondLabel] : [object.label];
    const gets = (object.value as Point2[]).slice(0, labels.length).map(
      (p, i) => `${tkzGetCommand(p, native.points, native.first)}{${labels[i]}}`,
    );
    return [native.command, ...gets].join(' ');
  }

  /**
   * The tkz command that intersects a line or segment with a circle, or two
   * circles, together with the points it finds and the index of the one tkz
   * calls first (see {@link tkzFirstIndex}). Which of them an object is, is
   * decided by its position: tkz intersects the whole supporting line of a
   * segment, so the kernel's numbering does not carry over. Null when there
   * is no native command, or none that reliably tells the points apart.
   */
  private circleIntersection(
    a: GeoObject,
    b: GeoObject,
  ): { command: string; points: Point2[]; first: number } | null {
    const lineCircle = this.lineCircleArgs(a, b);
    if (lineCircle) {
      const { line, circle } = lineCircle;
      const p1 = this.pointAt(line[0]);
      const p2 = this.pointAt(line[1]);
      const centre = this.pointAt(circle[0]);
      const support = supportingLine(lineCircle.lineObject.value);
      if (!p1 || !p2 || !centre || !support) return null;
      const circleValue = lineCircle.circleObject.value as Circle2;
      const points = intersectLineCircle(support, circleValue);
      if (isThroughCentre(support, circleValue)) return null; // computed coordinates instead
      return {
        command: `\\tkzInterLC(${line[0]},${line[1]})(${circle[0]},${circle[1]})`,
        points,
        first: points.length === 2 ? tkzFirstIndex(points, p1, centre) : 0,
      };
    }
    const circles = this.circleCircleArgs(a, b);
    if (circles) {
      const [c1, c2] = circles;
      const centre1 = this.pointAt(c1[0]);
      const centre2 = this.pointAt(c2[0]);
      if (!centre1 || !centre2) return null;
      const points = intersectCircles(a.value as Circle2, b.value as Circle2);
      return {
        command: `\\tkzInterCC(${c1[0]},${c1[1]})(${c2[0]},${c2[1]})`,
        points,
        first: points.length === 2 ? tkzCircleCircleFirst(points, centre1, centre2) : 0,
      };
    }
    return null;
  }

  private emitLine(object: GeoObject): void {
    // 1) Line(A, B): draw straight through the two points.
    const pair = this.linePointPair(object);
    if (pair) {
      this.pushDraw(`\\tkzDrawLine${tkzLineOptions(object)}(${pair[0]},${pair[1]})`);
      this.lineRefs.set(object.label, pair);
      return;
    }
    // 2) Bisector(A, B, C): the internal bisector of ∠ABC is the line
    // through the vertex B and the incenter of triangle ABC — the
    // incenter is native tkz-euclide, and the line B–incenter is exactly
    // the bisector at B.
    const bisector = callArgs3(object.rhs, 'Bisector');
    if (bisector) {
      const [armA, vertex, armC] = bisector;
      const pa = this.byLabel.get(armA);
      const pv = this.byLabel.get(vertex);
      const pc = this.byLabel.get(armC);
      if (pa?.kind === 'point' && pv?.kind === 'point' && pc?.kind === 'point') {
        const aux = this.nextAuxLabel();
        this.pushDef(
          `\\tkzDefTriangleCenter[in](${armA},${vertex},${armC}) ` +
            `\\tkzGetPoint{${aux}}`,
        );
        this.pointCoords.set(aux, incenter(pa.value, pv.value, pc.value));
        this.pushDraw(`\\tkzDrawLine${tkzLineOptions(object)}(${vertex},${aux})`);
        this.lineRefs.set(object.label, [vertex, aux]);
        return;
      }
    }
    // 3) Parallel/Perpendicular through a point of a resolvable line.
    const derived = this.derivedLineArgs(object);
    if (derived) {
      const aux = this.nextAuxLabel();
      this.pushDef(
        `\\tkzDefLine[${derived.command}=through ${derived.through}]` +
          `(${derived.base[0]},${derived.base[1]}) \\tkzGetPoint{${aux}}`,
      );
      // Where tkz-euclide puts that point (measured with the bundled
      // version): `through` plus the vector of the base, turned by 90° for a
      // perpendicular. Intersections need it to tell their points apart.
      const [from, to, through] = [...derived.base, derived.through].map((l) => this.pointAt(l));
      if (from && to && through) {
        const [dx, dy] = [to.x - from.x, to.y - from.y];
        const [vx, vy] = derived.command === 'parallel' ? [dx, dy] : [-dy, dx];
        this.pointCoords.set(aux, { kind: 'point', x: through.x + vx, y: through.y + vy });
      }
      this.pushDraw(`\\tkzDrawLine${tkzLineOptions(object)}(${derived.through},${aux})`);
      this.lineRefs.set(object.label, [derived.through, aux]);
      return;
    }
    // 4) Fallback: two computed points on the line.
    this.comment(object.definition);
    const [p1, p2] = pointsOnLine(object.value as Line2);
    const a1 = this.defineAuxPoint(p1);
    const a2 = this.defineAuxPoint(p2);
    this.pushDraw(`\\tkzDrawLine${tkzLineOptions(object)}(${a1},${a2})`);
    this.lineRefs.set(object.label, [a1, a2]);
  }

  private emitSegment(object: GeoObject): void {
    const args = callArgs(object.rhs, 'Segment');
    if (args) {
      const [a, b] = args.map((label) => this.byLabel.get(label));
      if (a?.kind === 'point' && b?.kind === 'point') {
        this.segmentPairs.push({ pair: args, options: tkzLineOptions(object) });
        this.lineRefs.set(object.label, args);
        return;
      }
    }
    // Fallback: the segment's current endpoints.
    this.comment(object.definition);
    const s = object.value as Segment2;
    const a1 = this.defineAuxPoint(s.p1);
    const a2 = this.defineAuxPoint(s.p2);
    this.segmentPairs.push({ pair: [a1, a2], options: tkzLineOptions(object) });
    this.lineRefs.set(object.label, [a1, a2]);
  }

  private emitCircle(object: GeoObject): void {
    const circle = object.value as Circle2;
    const { center, onCircle } = this.circleRefs(object);
    if (center && onCircle) {
      // Circle through a point: center + point on the circle.
      this.pushDraw(`\\tkzDrawCircle${tkzLineOptions(object)}(${center},${onCircle})`);
      return;
    }
    // Three points: the circumcenter is a native tkz construction
    // (\tkzDefTriangleCenter[circum]); draw the circle through the first
    // point around it. (The kernel rejects collinear triples, so the
    // circumcenter always exists.)
    const three = this.circleThreeArgs(object);
    if (three) {
      const circumcenter = this.nextAuxLabel();
      this.pushDef(
        `\\tkzDefTriangleCenter[circum](${three[0]},${three[1]},${three[2]}) ` +
          `\\tkzGetPoint{${circumcenter}}`,
      );
      this.pushDraw(`\\tkzDrawCircle${tkzLineOptions(object)}(${circumcenter},${three[0]})`);
      return;
    }
    // Radius form (or unresolvable center): define a point on the circle at
    // distance r from the center, then draw through it. (`\tkzDefCircle[R]`
    // does not exist in every tkz-euclide version, the bundled one included.)
    let centerRef = center;
    if (centerRef === null) {
      this.comment(object.definition);
      centerRef = this.defineAuxPoint(circle.center);
    }
    const aux = this.nextAuxLabel();
    const radius = /^Circle\s*\(([^,()]+),(.+)\)$/s.exec(object.rhs.trim());
    const amount = (radius && this.numberArg(radius[2])) ?? formatNumber(circle.radius);
    this.pushDef(
      `\\tkzDefShiftPoint[${centerRef}](${amount},0){${aux}}`,
    );
    this.pushDraw(`\\tkzDrawCircle${tkzLineOptions(object)}(${centerRef},${aux})`);
  }

  // -------------------------------------------------------------------------
  // Resolution helpers
  // -------------------------------------------------------------------------

  /**
   * Two point labels on a line object, when its definition is `Line(A, B)`
   * with two point objects — the drawing path of `emitLine`. Lines built
   * any other way (Parallel, Perpendicular, bare expressions) return null;
   * constructions that need a base line (intersections, parallel/
   * perpendicular) use {@link lineRefsOf} instead, which also covers
   * segments and derived lines.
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
   * `Parallel`/`Perpendicular` through a point of a line or segment, in
   * either argument order — the native tkz `DefLine` construction. The base
   * is resolved to the two point labels its drawing goes through
   * ({@link lineRefsOf}), so segments and derived lines (Parallel,
   * Perpendicular, fallbacks) work as well as plain `Line(A, B)`.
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
        if (point?.kind !== 'point') continue;
        if (!line || (line.kind !== 'line' && line.kind !== 'segment')) continue;
        const base = this.lineRefsOf(lineLabel);
        if (!base) continue;
        return { command, through: pointLabel, base };
      }
    }
    return null;
  }

  /**
   * The two point labels a line or segment object's tkz drawing goes
   * through — recorded while the base object was emitted (endpoints for a
   * native `Line(A, B)`/`Segment(A, B)`, helper points otherwise). Null
   * when the object is not a line/segment or has not been emitted yet.
   */
  private lineRefsOf(label: string): [string, string] | null {
    const object = this.byLabel.get(label);
    if (!object || !this.isLineKind(object)) return null;
    return this.lineRefs.get(label) ?? null;
  }

  /** The coordinates behind a point label: a kernel point or an export helper. */
  private pointAt(label: string): Point2 | null {
    const object = this.byLabel.get(label);
    if (object?.kind === 'point' && object.value !== null) {
      return object.value as Point2;
    }
    return this.pointCoords.get(label) ?? null;
  }

  /** Whether an object is a line or a segment (an intersectable 1D object). */
  private isLineKind(object: GeoObject): boolean {
    return object.kind === 'line' || object.kind === 'segment';
  }

  /**
   * Line + circle arguments as (line point pair, circle center, point on
   * circle), plus the two objects they were resolved from.
   */
  private lineCircleArgs(
    first: GeoObject,
    second: GeoObject,
  ): {
    line: [string, string];
    circle: [string, string];
    lineObject: GeoObject;
    circleObject: GeoObject;
  } | null {
    for (const [lineObj, circleObj] of [
      [first, second],
      [second, first],
    ] as const) {
      if (!this.isLineKind(lineObj) || circleObj.kind !== 'circle') continue;
      const line = this.lineRefsOf(lineObj.label);
      const circle = this.circlePointArgs(circleObj);
      if (line && circle) {
        return { line, circle, lineObject: lineObj, circleObject: circleObj };
      }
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

  /**
   * A number given as an expression, for a tkz command: with the macros of
   * the sliders in it, or else its current value. Null when it cannot be
   * computed here (distances, for example).
   */
  private numberArg(expression: string): string | null {
    const number = this.readNumber(expression);
    return number && this.writeNumber(number);
  }

  private readNumber(expression: string): TexNumber | null {
    return readNumber(expression, (name) => {
      const object = this.byLabel.get(name);
      if (object?.kind !== 'number' || typeof object.value !== 'number') return null;
      if (object.slider) {
        let macro = this.sliderMacros.get(name);
        if (!macro) {
          macro = sliderMacro(name, new Set(this.sliderMacros.values()));
          this.sliderMacros.set(name, macro);
        }
        return { value: object.value, tex: macro, isParametric: true };
      }
      // A number computed from sliders follows them, too.
      const computed = this.readNumber(object.rhs);
      if (computed?.isParametric) return { ...computed, tex: `(${computed.tex})` };
      return { value: object.value, tex: formatNumber(object.value), isParametric: false };
    });
  }

  private writeNumber({ value, tex, isParametric }: TexNumber): string {
    if (!isParametric) return formatNumber(value);
    // A macro of its own needs no evaluation.
    return /^\\[A-Za-z]+$/.test(tex) ? tex : `\\fpeval{${tex}}`;
  }

  /** `Circle(A, B, C)` with all three arguments being point objects. */
  private circleThreeArgs(circle: GeoObject): [string, string, string] | null {
    if (circle.kind !== 'circle') return null;
    const match =
      /^Circle\s*\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/.exec(
        circle.rhs.trim(),
      );
    if (!match) return null;
    const labels = match.slice(1);
    if (!labels.every((label) => this.byLabel.get(label)?.kind === 'point')) {
      return null;
    }
    return labels as [string, string, string];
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
    this.pointCoords.set(label, p);
    this.pushDef(`\\tkzDefPoint(${formatNumber(p.x)}, ${formatNumber(p.y)}){${label}}`);
    return label;
  }

  /** A free-point declaration (first section). */
  private pushFree(text: string): void {
    this.freeDefs.push(text);
  }

  /** A dependent-object declaration (second section). */
  private pushDef(text: string): void {
    this.depDefs.push(text);
  }

  /** A drawing command (third section). */
  private pushDraw(text: string): void {
    this.draws.push(text);
  }

  /**
   * A one-line `%` comment. The text is user input (definitions), so
   * control characters are replaced: TeX ends a line — and with it the
   * comment — at a bare carriage return too, and whatever followed would
   * run as TeX code.
   */
  private comment(text: string): void {
    if (!this.comments) return;
    const line = text.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').replace(/%/g, '\\%');
    this.depDefs.push(`% ${line}`);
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