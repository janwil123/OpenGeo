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
 * The kernel object model.
 *
 * Every mathematical object managed by the {@link Kernel} is a node in the
 * dependency graph. Geometric values (points, lines, ...) are plain,
 * serializable data structures so that the presentation layer can render
 * them without importing any kernel logic.
 */

import type { CasCommand, CasPlaceholder } from './cas.js';

/** A point in the 2D plane. */
export interface Point2 {
  kind: 'point';
  x: number;
  y: number;
}

/** A line in standard form: `a·x + b·y = c`. */
export interface Line2 {
  kind: 'line';
  a: number;
  b: number;
  c: number;
}

/** A line segment between two endpoints. */
export interface Segment2 {
  kind: 'segment';
  p1: Point2;
  p2: Point2;
}

/** A circle defined by its center and radius. */
export interface Circle2 {
  kind: 'circle';
  center: Point2;
  radius: number;
}

/** Any geometric value produced by the kernel. */
export type Geometry = Point2 | Line2 | Segment2 | Circle2;

/**
 * A function object. The expression is stored as a string and evaluated
 * lazily (on demand, or by the renderer when sampling), so changes to
 * referenced objects are picked up automatically.
 */
export interface FunctionValue {
  kind: 'function';
  /** The variable bound at evaluation time, e.g. "x" in `f(x) = x^2`. */
  variable: string;
  /** The expression body, e.g. "x^2 + A.x". */
  expression: string;
}

/** The computed value of a kernel object. */
export type ObjectValue = Geometry | FunctionValue | number | Point2[];

/**
 * The limits and step of a slider — see {@link GeoObject.slider}.
 */
export interface SliderLimits {
  min: number;
  max: number;
  step: number;
}

export type ObjectKind =
  | 'point'
  | 'line'
  | 'segment'
  | 'circle'
  | 'points'
  | 'function'
  | 'number';

/**
 * CAS command metadata, present when an object was created by a CAS command
 * (e.g. `g(x) = Derivative(f)`). Drives reactive re-derivation and the
 * placeholder → value resolution at evaluation time.
 */
export interface CasMetadata {
  command: CasCommand;
  /** Label of the target function object, when the command operates on one. */
  targetLabel?: string;
  /** Placeholder symbol → original reference (e.g. `A.x`). */
  placeholders: CasPlaceholder[];
}

/** The line types, widths and colors an object can be drawn with. */
export const LINE_DASHES = ['solid', 'dashed', 'dotted', 'dash-dotted'] as const;
export const LINE_WIDTHS = ['thin', 'normal', 'thick', 'very-thick'] as const;
export const LINE_COLORS = [
  'black',
  'gray',
  'red',
  'orange',
  'green',
  'teal',
  'blue',
  'violet',
] as const;
export type LineDash = (typeof LINE_DASHES)[number];
export type LineWidth = (typeof LINE_WIDTHS)[number];
export type LineColor = (typeof LINE_COLORS)[number];

/**
 * How an object's line is drawn; absent means solid, normal and the color
 * given by {@link defaultLineColor}.
 */
export interface LineStyle {
  dash?: LineDash;
  width?: LineWidth;
  color?: LineColor;
}

/** Circles are gray unless set otherwise, as in tkz-euclide; the rest is black. */
export function defaultLineColor({ kind }: Pick<GeoObject, 'kind'>): LineColor {
  return kind === 'circle' ? 'gray' : 'black';
}

/** True for the objects drawn with lines: those have a line style. */
export function hasLineStyle({ kind, measurement }: Pick<GeoObject, 'kind' | 'measurement'>): boolean {
  return (
    kind === 'line' ||
    kind === 'segment' ||
    kind === 'circle' ||
    kind === 'function' ||
    measurement === 'angle'
  );
}

/**
 * What is written at a measured angle and how it is marked; default first.
 * `auto` is the value and a single arc, or for a right angle the right-angle
 * symbol without a label. `text` is the style's own `text`, which need not be
 * unique or true: that is up to the user, like giving angles the same mark.
 */
export const ANGLE_LABELS = ['auto', 'value', 'name', 'text', 'none'] as const;
export const ANGLE_MARKS = [
  'auto',
  'arc',
  'double-arc',
  'triple-arc',
  'tick',
  'double-tick',
  'triple-tick',
] as const;
/** Radius of a measured angle's arc, in canvas pixels. */
export const ANGLE_RADIUS = { min: 12, max: 150, default: 26 } as const;
export type AngleLabel = (typeof ANGLE_LABELS)[number];
export type AngleMarkStyle = (typeof ANGLE_MARKS)[number];

/** How a measured angle is shown; absent properties have the default. */
export interface AngleStyle {
  label?: AngleLabel;
  /** What is written when `label` is `text`; absent otherwise. */
  text?: string;
  mark?: AngleMarkStyle;
  /** See {@link ANGLE_RADIUS}; a right angle's square grows in proportion. */
  radius?: number;
}

/**
 * A single node in the kernel's dependency graph.
 *
 * `deps` lists the labels of objects referenced by `rhs`; the kernel keeps
 * the {@link DependencyGraph} in sync with these edges so that moving or
 * updating one object recomputes everything that depends on it.
 */
export interface GeoObject {
  /** Unique internal id (stable for the lifetime of the object). */
  id: string;
  /** User-facing name, e.g. "A" or "f". Unique within the kernel. */
  label: string;
  kind: ObjectKind;
  /** The original input that created this object, e.g. `A = Point(1, 2)`. */
  definition: string;
  /** The expression actually evaluated (the right-hand side of the input). */
  rhs: string;
  /** Labels of objects referenced by `rhs` (dependency edges). */
  deps: string[];
  /**
   * The computed value — or `null` when the object does not currently
   * exist: an intersection of objects that do not meet, or geometry that is
   * degenerate right now (a line through two points that coincide). The
   * object is recorded and keeps recomputing, so it reappears as soon as the
   * geometry allows; nonexistence also propagates to everything that depends
   * on it (see the kernel README).
   */
  value: ObjectValue | null;
  /** CAS metadata (only for objects created by CAS commands). */
  cas?: CasMetadata;
  /**
   * Measurement metadata (only for number objects created by a bare
   * `Distance(...)`, `Angle(...)` or `Area(...)` definition). Marks the
   * object as a measurement so the renderer can draw its mark on the
   * canvas; the measured geometry is taken from `deps` (length: the
   * measured segment or the two points; angle: arm, vertex, arm — in
   * definition order; area: the circle, or the polygon's vertices in
   * order). Geometry the renderer cannot anchor (e.g. a point-line
   * distance) simply gets no mark.
   */
  measurement?: 'length' | 'angle' | 'area';
  /**
   * User-adjusted label offset in screen pixels, applied on top of the
   * label's default position — the select tool's label drag stores its
   * result here so labels can be moved away from overlapping objects.
   * Absent when the label sits at its default spot.
   */
  labelOffset?: { dx: number; dy: number };
  /**
   * When true, the object is not drawn on the canvas and cannot be picked
   * there; the algebra pane shows it dimmed with a control to show it
   * again. Hiding is purely visual: the object keeps computing and its
   * dependent objects keep updating. Persisted as a `# hidden <label>`
   * directive line (see serialize.ts).
   */
  hidden?: boolean;
  /**
   * Line type, width and color, set with `Kernel.setLineStyle`; absent for
   * a solid black line of normal width. Persisted as a `# style <label> <words>` directive.
   */
  lineStyle?: LineStyle;
  /**
   * Label, mark and arc radius of a measured angle, set with `Kernel.setAngleStyle`.
   * Persisted as an `# angleStyle <label> <words>` directive.
   */
  angleStyle?: AngleStyle;
  /**
   * Slider metadata (only for number objects declared as
   * `Slider(value, min, max, step)`). Marks the number as a user-controlled
   * parameter: the canvas draws a slider widget for it, and
   * `Kernel.setSliderValue` sets its value (clamped to the limits, snapped
   * to the step). Like a free point's position, the value is set by the
   * user, not by the definition — recomputation never overwrites it (the
   * object has no dependencies). The declaration replays through
   * serialization from the *current* value.
   */
  slider?: SliderLimits;
  /**
   * World-coordinate anchor of a canvas formula box — present only on
   * number objects created by `Kernel.defineText`. The UI draws the box
   * (rendered expression + live value) at this position; dragging the box
   * moves the anchor (`Kernel.setTextAnchor`). Presentation data stored on
   * the object, like `labelOffset`; persisted as a
   * `# textAnchor <label> <x> <y>` directive (see serialize.ts).
   */
  textAnchor?: { x: number; y: number };
}