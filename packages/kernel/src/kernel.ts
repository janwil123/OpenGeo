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
 * The reactive kernel: the single source of truth for the mathematical
 * world (see docs/architecture.md).
 *
 * Objects are nodes in a {@link DependencyGraph}. When a point is moved or
 * an object is updated, the kernel topologically sorts the downstream
 * subgraph and recomputes every dependent object, so the whole construction
 * stays consistent.
 *
 * Function objects are evaluated lazily: their expression is stored as a
 * string and evaluated against the *current* values of their dependencies,
 * which keeps them automatically up to date without recomputation.
 *
 * CAS commands (`g(x) = Derivative(f)`, `Integral`, `Simplify`, `Expand`,
 * `Factor`) produce function objects too. Object references inside CAS
 * expressions become placeholder symbols that resolve to current values at
 * evaluation time (reactive), and CAS-of-function results are re-derived
 * when their target function changes.
 */

import {
  CAS_PATTERN,
  CAS_WORD_PATTERN,
  findRefs,
  runCasCommand,
  substituteRefs,
  type CasCommand,
  type CasPlaceholder,
} from './cas.js';
import { DependencyGraph, type GraphSnapshot } from './graph.js';
import { formatNumber } from './format.js';
import {
  assertValidLabel,
  desugarPipes,
  evaluateExpression,
  extractDependencies,
  findUndefinedSymbols,
  parseDefinition,
  renameReferences,
  resultKind,
  type ParsedDefinition,
} from './parser.js';
import { foot, isCircle, isLine, isPoint, isSegment } from './geometry.js';
import {
  ANGLE_LABELS,
  ANGLE_MARKS,
  ANGLE_RADIUS,
  LINE_COLORS,
  LINE_DASHES,
  LINE_WIDTHS,
  defaultLineColor,
  hasLineStyle,
} from './types.js';
import type {
  AngleStyle,
  CasMetadata,
  FunctionValue,
  GeoObject,
  LineStyle,
  ObjectKind,
  ObjectValue,
  Point2,
  SliderLimits,
} from './types.js';

/** Letters used for auto-generated point labels (I and O skipped: confusable). */
const AUTO_LABEL_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('');

/**
 * Letters used for auto-generated curve labels (lines, segments, circles):
 * lowercase, with the same skips (i, o) plus the general convention that
 * curves get small letters while points get capital ones. Note that `e`
 * (Euler's number in mathjs) is *not* skipped: a bare curve auto-labelled
 * `e` shadows the constant inside expressions that reference it.
 */
const AUTO_LABEL_CURVE_LETTERS = 'abcdefghjklmnpqrstuvwxyz'.split('');

/**
 * Letters used for angle auto labels: Greek, skipping the Latin-confusable
 * ι/υ/ο and the reserved constant π (same spirit as the i/o skips above).
 */
const AUTO_LABEL_GREEK_LETTERS = 'αβγδεζηθκλμνξρστφχψω'.split('');

/** Rhs heads that produce a curve → lowercase auto label; everything else (points, numbers, ...) stays uppercase. */
const CURVE_RHS_PATTERN = /^(Line|Segment|Circle)\s*\(/;

/** Rhs head that produces an angle measurement → Greek auto label. */
const ANGLE_RHS_PATTERN = /^Angle\s*\(/;

/**
 * A bare measurement call — the whole definition is `Distance(...)`,
 * `Angle(...)` or `Area(...)` with simple (parenthesis-free) arguments.
 * Marks the resulting number object as a measurement for canvas
 * rendering; composite expressions (`2 * Distance(s)`, ...) stay plain
 * numbers.
 */
const MEASUREMENT_PATTERN = /^\s*(Distance|Angle|Area)\s*\([^()]*\)\s*$/;

/**
 * A bare `Intersection(a, b)` call — the whole definition. When the
 * intersection yields a point *list* (line∩circle, circle∩circle), the
 * definition creates one point object per point instead of a single list
 * object, so the points are named and managed independently.
 */
const INTERSECTION_PATTERN = /^\s*Intersection\s*\([^()]*\)\s*$/;

/**
 * An indexed intersection definition — `Intersection(a, b)[n]`, the whole
 * definition. The kernel evaluates it specially (see
 * {@link Kernel.evalIndexedIntersection}): a missing intersection point
 * yields a *nonexistent* point (`value: null`) instead of mathjs's
 * "index out of range" error, so a construction survives the geometry
 * moving through non-intersecting configurations.
 */
const INDEXED_INTERSECTION_PATTERN = /^\s*Intersection\s*\(([\s\S]+)\)\s*\[\s*(\d+)\s*\]\s*$/;

/**
 * A `Foot(object, x, y)` definition with plain numeric anchor coordinates —
 * the shape the canvas point tool creates when it attaches a point to a
 * line, segment or circle. Only such points can be slid along their object
 * ({@link Kernel.moveAttachedPoint}): anchors that are expressions or
 * object references keep their definition-driven semantics and are edited
 * through {@link Kernel.update} instead.
 */
const FOOT_PATTERN = /^Foot\s*\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/;

/** A plain numeric literal (the anchor coordinates of an attached point). */
const NUMBER_TEXT_PATTERN = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;

/**
 * A slider declaration — `Slider(value, min, max, step)`, the whole
 * definition. All four arguments must be plain numeric literals: a slider
 * is free (its value is set by dragging, not by its dependencies), so it
 * must not reference other objects. The kernel attaches the limits as
 * metadata; the mathjs function itself only checks arity and the value
 * (see parser.ts).
 */
const SLIDER_PATTERN =
  /^Slider\s*\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/;

/**
 * The attachment target of a `Foot(object, x, y)` definition with numeric
 * anchors — the object's label — or null when the rhs is not such a
 * definition (other heads, non-numeric anchors, nested expressions).
 */
function attachedFootTarget(rhs: string): string | null {
  const match = FOOT_PATTERN.exec(rhs.trim());
  if (!match) return null;
  if (!NUMBER_TEXT_PATTERN.test(match[2].trim())) return null;
  if (!NUMBER_TEXT_PATTERN.test(match[3].trim())) return null;
  return match[1].trim();
}

/** Maximum number of undo steps kept. */
const MAX_HISTORY = 100;

/** A full kernel state snapshot, used for undo/redo. */
interface KernelSnapshot {
  /** Deep-cloned objects, in creation order. */
  objects: GeoObject[];
  byLabel: Map<string, string>;
  graph: GraphSnapshot;
  nextId: number;
  nextPlaceholderId: number;
}

interface ObjectPlan {
  kind: ObjectKind;
  /** The computed value — `null` for a nonexistent object (missing intersection). */
  value: ObjectValue | null;
  deps: string[];
  cas?: CasMetadata;
  measurement?: 'length' | 'angle' | 'area';
  /** Slider limits (only for `Slider(...)` declarations). */
  slider?: SliderLimits;
}

export interface DefineOptions {
  /**
   * Accept a definition whose geometry is degenerate right now (a circle
   * through three collinear points, …): the object is created nonexistent.
   * For replaying saved constructions, which may be in such a state; a user
   * typing a definition gets an error instead.
   */
  allowDegenerate?: boolean;
}

export class Kernel {
  private readonly objects = new Map<string, GeoObject>();
  private readonly byLabel = new Map<string, string>();
  private readonly graph = new DependencyGraph();
  private readonly listeners = new Set<() => void>();
  private nextId = 1;
  private nextPlaceholderId = 1;
  private version = 0;

  // History (undo/redo) + transactions.
  private undoStack: KernelSnapshot[] = [];
  private redoStack: KernelSnapshot[] = [];
  private transactionDepth = 0;
  private transactionActive = false;
  private transactionChanged = false;
  private transactionSnapshot: KernelSnapshot | null = null;

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------

  /** All objects in creation order. */
  listObjects(): GeoObject[] {
    return [...this.objects.values()];
  }

  /** Look up an object by label or internal id. Throws if unknown. */
  getObject(idOrLabel: string): GeoObject {
    const id = this.byLabel.get(idOrLabel) ?? idOrLabel;
    const object = this.objects.get(id);
    if (!object) {
      throw new Error(`Unknown object: "${idOrLabel}"`);
    }
    return object;
  }

  hasObject(idOrLabel: string): boolean {
    const id = this.byLabel.get(idOrLabel) ?? idOrLabel;
    return this.objects.has(id);
  }

  /**
   * True if an object's value is fixed by its definition — it has
   * dependencies. Dependent points cannot be moved (see
   * {@link Kernel.movePoint}); only free points (no deps) have degrees of
   * freedom.
   */
  isDependent(object: GeoObject): boolean {
    return object.deps.length > 0;
  }

  /** Incremented on every mutation — useful for React's useSyncExternalStore. */
  getVersion(): number {
    return this.version;
  }

  /** Subscribe to mutations. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // -------------------------------------------------------------------------
  // History (undo/redo) and transactions
  // -------------------------------------------------------------------------

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Revert the last change. No-op when empty or inside a transaction. */
  undo(): void {
    if (this.transactionDepth > 0) return;
    const snap = this.undoStack.pop();
    if (!snap) return;
    this.redoStack.push(this.snapshot());
    this.restore(snap);
    this.notify();
  }

  /** Re-apply the last undone change. No-op when empty or inside a transaction. */
  redo(): void {
    if (this.transactionDepth > 0) return;
    const snap = this.redoStack.pop();
    if (!snap) return;
    this.undoStack.push(this.snapshot());
    this.restore(snap);
    this.notify();
  }

  /**
   * Group several mutations into a single undo step (e.g. a point drag).
   * Must be paired with {@link endTransaction}; nesting is supported.
   */
  beginTransaction(): void {
    this.transactionDepth++;
    if (this.transactionDepth === 1) {
      this.transactionActive = true;
      this.transactionChanged = false;
      this.transactionSnapshot = this.snapshot();
    }
  }

  endTransaction(): void {
    if (this.transactionDepth === 0) return;
    this.transactionDepth--;
    if (this.transactionDepth > 0 || !this.transactionActive) return;
    this.transactionActive = false;
    if (this.transactionChanged && this.transactionSnapshot) {
      this.undoStack.push(this.transactionSnapshot);
      this.trimHistory();
      this.redoStack = [];
      this.notify(); // history changed (button states)
    }
    this.transactionSnapshot = null;
  }

  /** Remove all objects (undoable). */
  clear(): void {
    if (this.objects.size === 0) return;
    this.recordMutation();
    this.objects.clear();
    this.byLabel.clear();
    this.graph.clear();
    this.notify();
  }

  // -------------------------------------------------------------------------
  // Commands
  // -------------------------------------------------------------------------

  /**
   * Create an object from user input, e.g. `A = Point(1, 2)`, `f(x) = x^2`,
   * `g(x) = Derivative(f)` or a bare expression like `Point(3, 4)` (which
   * gets an auto label).
   *
   * A bare `Intersection(a, b)` whose result is a point list (line∩circle,
   * circle∩circle, segment∩circle) creates one point object per *candidate*
   * intersection point (two for pairs involving a circle), named
   * independently. A candidate whose intersection does not exist right now
   * (or ever, until the geometry moves) is created as a *nonexistent*
   * point: recorded, recomputed like any other object, drawn nowhere — and
   * appearing as soon as the objects meet (see the kernel README).
   */
  define(input: string, options: DefineOptions = {}): GeoObject {
    const parsed = parseDefinition(input);
    const label = parsed.label ?? this.nextAutoLabel(parsed.rhs);
    this.assertLabelAvailable(label);

    // A bare Intersection with a point-list result creates one point object
    // per point (see defineIntersectionPoints). Single-point pairs
    // (line∩line, segment∩line, segment∩segment) yield one point and go
    // through the ordinary path below.
    if (INTERSECTION_PATTERN.test(parsed.rhs)) {
      const created = this.defineIntersectionPoints(parsed, label);
      if (created) return created[0];
    }

    const plan = this.planObject(parsed, label, options);
    const object: GeoObject = {
      id: `obj_${this.nextId++}`,
      label,
      kind: plan.kind,
      definition: input.trim(),
      rhs: parsed.rhs,
      deps: plan.deps,
      value: plan.value,
    };
    if (plan.cas) object.cas = plan.cas;
    if (plan.measurement) object.measurement = plan.measurement;
    if (plan.slider) object.slider = plan.slider;

    this.recordMutation();
    this.objects.set(object.id, object);
    this.byLabel.set(label, object.id);
    this.graph.addNode(object.id);
    for (const dep of plan.deps) {
      this.graph.addDependency(object.id, this.byLabel.get(dep)!);
    }

    this.notify();
    return object;
  }

  /**
   * Define the point objects of a bare `Intersection(a, b)` definition.
   * Returns the created objects when the intersection yields a point list
   * (line∩circle, circle∩circle, segment∩circle) — one object per candidate
   * point, each defined as `Intersection(a, b)[n]` so the stored
   * definitions replay through the ordinary single-object path — or null
   * when the intersection is a single point (line∩line, segment∩line,
   * segment∩segment), which the caller handles normally.
   *
   * Both candidates are created even when the objects do not meet right
   * now (or meet in a single point): a candidate without an intersection
   * is recorded as a *nonexistent* point and appears as soon as the
   * geometry intersects again. The same holds when a dependency does not
   * exist yet — every candidate is then nonexistent from the start.
   */
  private defineIntersectionPoints(
    parsed: ParsedDefinition,
    firstLabel: string,
  ): GeoObject[] | null {
    const deps = this.extractDeps(parsed.rhs, firstLabel, parsed.variable);
    this.validateSymbols(parsed.rhs, firstLabel, parsed.variable);
    const kinds = deps.map((dep) => this.getObject(dep).kind);
    intersectionCandidateCount(kinds); // validates the pair (throws if unsupported)

    // The points to record: the current intersection points, or — when a
    // dependency does not exist (yet) — nothing at all, so every candidate
    // is recorded nonexistent.
    let points: (Point2 | null)[];
    if (deps.some((dep) => this.isNullValued(dep))) {
      if (kinds.filter((kind) => kind === 'circle').length === 0) {
        // Single-point pair (line∩line, segment∩line, segment∩segment): the
        // ordinary single-object path handles it — planObject stores a
        // definition with a nonexistent dependency as a nonexistent point.
        return null;
      }
      points = [null, null];
    } else {
      // Single points (line∩line, segment∩line) go through the ordinary
      // single-object path.
      if (!kinds.includes('circle')) return null;
      points = [1, 2].map((n) => this.evaluateRhs(`${parsed.rhs}[${n}]`, deps) as Point2 | null);
    }

    // One mutation (one undo step) for all created points.
    this.recordMutation();
    const created: GeoObject[] = [];
    let label = firstLabel;
    for (let i = 0; i < points.length; i++) {
      // The first point is registered before the next auto label is drawn,
      // so the labels cannot collide.
      if (i > 0) label = this.nextAutoLabel(`${parsed.rhs}[${i + 1}]`);
      const rhs = `${parsed.rhs}[${i + 1}]`;
      const object: GeoObject = {
        id: `obj_${this.nextId++}`,
        label,
        kind: 'point',
        definition: `${label} = ${rhs}`,
        rhs,
        deps: [...deps],
        value: points[i] ?? null,
      };
      this.objects.set(object.id, object);
      this.byLabel.set(label, object.id);
      this.graph.addNode(object.id);
      for (const dep of deps) {
        this.graph.addDependency(object.id, this.byLabel.get(dep)!);
      }
      created.push(object);
    }
    this.notify();
    return created;
  }

  /**
   * Redefine an existing object (same label required). Downstream objects
   * are recomputed and CAS dependents re-derived afterwards. Throws before
   * mutating anything if the input is invalid or would create a cycle.
   */
  update(idOrLabel: string, input: string): GeoObject {
    const object = this.getObject(idOrLabel);
    const parsed = parseDefinition(input);
    const label = parsed.label ?? object.label;
    if (label !== object.label) {
      throw new Error(
        `Cannot rename "${object.label}" to "${label}" through update — ` +
          `use the Rename command (or the right-click menu) instead`,
      );
    }

    const plan = this.planObject(parsed, object.label);

    // A bare Intersection with a point-list result creates several objects;
    // an existing object cannot become a list of points.
    if (plan.kind === 'points') {
      throw new Error(
        `Intersection of two objects creates new points — give them labels, ` +
          `e.g. F = Intersection(a, b)[1] and G = Intersection(a, b)[2]`,
      );
    }

    // Reject cycles before touching any state: a cycle would mean the object
    // would end up depending on one of its own descendants.
    for (const dep of plan.deps) {
      const depId = this.byLabel.get(dep);
      if (depId !== undefined && depId !== object.id && this.graph.hasPath(depId, object.id)) {
        throw new Error(
          `Dependency cycle: "${object.label}" cannot depend on "${dep}" (its own descendant)`,
        );
      }
    }

    // Dependents may not accept the new definition (a midpoint of what is
    // now a line): undo everything then, so that nothing is half-updated.
    const before = this.snapshot();
    const { undoStack, redoStack, transactionChanged } = this;
    this.undoStack = [...undoStack];
    this.recordMutation();
    try {
      this.applyPlan(object, input, parsed, plan);
    } catch (err) {
      this.restore(before);
      Object.assign(this, { undoStack, redoStack, transactionChanged });
      throw err;
    }
    this.notify();
    return object;
  }

  private applyPlan(
    object: GeoObject,
    input: string,
    parsed: ParsedDefinition,
    plan: ObjectPlan,
  ): void {
    for (const dep of object.deps) {
      const depId = this.byLabel.get(dep);
      if (depId !== undefined) this.graph.removeDependency(object.id, depId);
    }
    object.definition = input.trim();
    object.rhs = parsed.rhs;
    object.deps = plan.deps;
    object.kind = plan.kind;
    object.value = plan.value;
    if (plan.cas) {
      object.cas = plan.cas;
    } else {
      delete object.cas;
    }
    if (plan.measurement) {
      object.measurement = plan.measurement;
    } else {
      delete object.measurement;
    }
    if (!hasLineStyle(object)) delete object.lineStyle;
    if (object.measurement !== 'angle') delete object.angleStyle;
    if (plan.slider) {
      object.slider = plan.slider;
    } else {
      delete object.slider;
    }
    for (const dep of plan.deps) {
      this.graph.addDependency(object.id, this.byLabel.get(dep)!);
    }

    this.recomputeDownstream(object.id, true);
    this.rederiveCas(object.label);
  }

  /**
   * Move a **free** point (the interaction-layer primitive from the
   * architecture doc): recomputes every downstream object in topological
   * order. Dependent points are fixed by their definition and cannot be
   * moved — use {@link Kernel.update} to redefine them instead, or
   * {@link Kernel.moveAttachedPoint} to slide a point that is attached to
   * a line, segment or circle along it.
   */
  movePoint(idOrLabel: string, x: number, y: number): void {
    const object = this.getObject(idOrLabel);
    if (object.kind !== 'point') {
      throw new Error(`Cannot move "${object.label}": it is a ${object.kind}, not a point`);
    }
    if (this.isDependent(object)) {
      throw new Error(
        `Cannot move "${object.label}": dependent points are fixed by their definition ` +
          `(depends on ${object.deps.join(', ')})`,
      );
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error('Coordinates must be finite numbers');
    }
    this.recordMutation();
    object.value = { kind: 'point', x, y };
    this.recomputeDownstream(object.id);
    this.notify();
  }

  /**
   * True if the object is an *attached* point — defined as
   * `Foot(object, x, y)` with numeric anchors on a line, segment or
   * circle that currently exists — and can therefore be slid along its
   * object with {@link Kernel.moveAttachedPoint}. Every other dependent
   * point is fixed by its definition.
   */
  canMoveAlong(object: GeoObject): boolean {
    if (object.kind !== 'point') return false;
    const target = attachedFootTarget(object.rhs);
    if (target === null) return false;
    const id = this.byLabel.get(target);
    if (id === undefined) return false;
    const targetObject = this.objects.get(id);
    if (!targetObject || targetObject.value === null) return false;
    return (
      targetObject.kind === 'line' ||
      targetObject.kind === 'segment' ||
      targetObject.kind === 'circle'
    );
  }

  /**
   * Move an *attached* point — one defined as `Foot(object, x, y)` — along
   * the object it is attached to: the anchor becomes `(x, y)` and the
   * point slides to the point of the object closest to them. For a
   * segment the projection is clamped to the endpoints, so the point
   * never leaves the segment; for a circle it travels around the circle
   * towards the anchor.
   *
   * The stored definition is rewritten with the new anchor (so the
   * position survives save/load), and everything downstream recomputes.
   * The UI wraps a drag in a transaction, making the whole slide a single
   * undo step. Throws for points that are not attached (see
   * {@link Kernel.canMoveAlong}), for non-point objects, and for
   * non-finite coordinates.
   */
  moveAttachedPoint(idOrLabel: string, x: number, y: number): void {
    const object = this.getObject(idOrLabel);
    if (object.kind !== 'point') {
      throw new Error(`Cannot move "${object.label}": it is a ${object.kind}, not a point`);
    }
    const target = attachedFootTarget(object.rhs);
    if (target === null) {
      throw new Error(
        `Cannot move "${object.label}" along an object: only points attached to a line, ` +
          `segment or circle (Foot(...)) can be slid along it — edit its definition instead`,
      );
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error('Coordinates must be finite numbers');
    }
    const targetObject = this.getObject(target);
    if (
      targetObject.value === null ||
      (targetObject.kind !== 'line' &&
        targetObject.kind !== 'segment' &&
        targetObject.kind !== 'circle')
    ) {
      throw new Error(
        `Cannot move "${object.label}": its object "${target}" no longer exists as a line, segment or circle`,
      );
    }
    this.recordMutation();
    const rhs = `Foot(${target}, ${formatNumber(x)}, ${formatNumber(y)})`;
    // The definition carries the old rhs verbatim (it is the user's input,
    // with or without a label); swap the rhs for the new anchor.
    object.definition = object.definition.split(object.rhs).join(rhs);
    object.rhs = rhs;
    object.value = foot(targetObject.value, x, y);
    this.recomputeDownstream(object.id);
    this.notify();
  }

  /**
   * Set the value of a **slider** — a number object declared as
   * `Slider(value, min, max, step)`. The value is clamped to the limits and
   * snapped to the step grid (counted from `min`), and everything that
   * depends on the slider recomputes — the construction follows the slider
   * live. Like moving a free point, this is one undo step (the UI wraps a
   * drag in a transaction); the value is user-controlled, so recomputation
   * never overwrites it (a slider has no dependencies).
   *
   * Throws for objects that are not sliders and for non-finite values.
   */
  setSliderValue(idOrLabel: string, value: number): void {
    const object = this.getObject(idOrLabel);
    if (!object.slider) {
      throw new Error(`Cannot set the value of "${object.label}": it is not a slider`);
    }
    if (!Number.isFinite(value)) {
      throw new Error('Slider value must be a finite number');
    }
    const { min, max, step } = object.slider;
    // Snap to the step grid (counted from min), then clamp to the limits.
    const snapped = min + Math.round((value - min) / step) * step;
    const clamped = Math.min(max, Math.max(min, snapped));
    // Clean floating-point noise from the step arithmetic (0.1 × 3 …).
    const next = parseFloat(clamped.toPrecision(12));
    this.recordMutation();
    object.value = next;
    this.recomputeDownstream(object.id);
    this.notify();
  }

  /**
   * Set — or, with `null`, clear — the user-adjusted screen-pixel offset of
   * an object's label(s): the select tool's label drag stores its result
   * here so labels can be moved away from overlapping objects. Undoable
   * like any other mutation.
   */
  setLabelOffset(idOrLabel: string, offset: { dx: number; dy: number } | null): void {
    const object = this.getObject(idOrLabel);
    if (offset !== null && (!Number.isFinite(offset.dx) || !Number.isFinite(offset.dy))) {
      throw new Error('Label offset must be finite numbers');
    }
    this.recordMutation();
    if (offset) {
      object.labelOffset = { dx: offset.dx, dy: offset.dy };
    } else {
      delete object.labelOffset;
    }
    this.notify();
  }

  /**
   * Create a canvas formula box: a number object — any numeric expression
   * (`|AB| / |CD|`, `sqrt(2)`, a slider reference, …) — anchored at the
   * given world coordinates. The UI draws the expression and its live
   * value at the anchor; like every object it recomputes when its
   * dependencies move. Creation is one undo step.
   *
   * The expression must evaluate to a number — a point, a line, … is
   * rejected before anything is created. LaTeX-style sugar (`\frac{…}{…}`,
   * `\sqrt{…}`) is expanded by the caller (see the UI); the kernel takes
   * plain expressions.
   */
  defineText(expression: string, anchor: { x: number; y: number }): GeoObject {
    if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) {
      throw new Error('Text anchor must be finite coordinates');
    }
    // Plan first so a non-number expression (a point, a line, …) fails
    // before anything is created — a formula box shows a value.
    const parsed = parseDefinition(expression);
    const plan = this.planObject(parsed, parsed.label ?? this.nextAutoLabel(parsed.rhs));
    if (plan.kind !== 'number') {
      throw new Error(`A formula box evaluates to a number — this expression is a ${plan.kind}`);
    }
    this.beginTransaction();
    try {
      const object = this.define(expression);
      object.textAnchor = { x: anchor.x, y: anchor.y };
      return object;
    } finally {
      this.endTransaction();
    }
  }

  /**
   * Move a canvas formula box: set its world-coordinate anchor. Undoable
   * like any other mutation; the UI wraps a drag in a transaction so a
   * whole drag undoes as one step. Only number objects are formula boxes
   * (the kind `defineText` creates).
   */
  setTextAnchor(idOrLabel: string, anchor: { x: number; y: number }): void {
    const object = this.getObject(idOrLabel);
    if (object.kind !== 'number') {
      throw new Error(`"${object.label}" is not a formula box — a formula box is a number object`);
    }
    if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) {
      throw new Error('Text anchor must be finite coordinates');
    }
    this.recordMutation();
    object.textAnchor = { x: anchor.x, y: anchor.y };
    this.notify();
  }

  /**
   * Show or hide an object on the canvas. Hiding is purely visual: the
   * object keeps its value, dependent objects keep updating, and the
   * algebra pane lists it (dimmed) with a control to show it again. The
   * state is undoable and persisted with the construction (see
   * serialize.ts). Setting the state the object already has is a no-op
   * (no undo step recorded).
   */
  setHidden(idOrLabel: string, hidden: boolean): void {
    const object = this.getObject(idOrLabel);
    if (Boolean(object.hidden) === hidden) return;
    this.recordMutation();
    if (hidden) {
      object.hidden = true;
    } else {
      delete object.hidden;
    }
    this.notify();
  }

  /**
   * Set the line type, width and/or color of a line, segment, circle,
   * function or measured angle; what `style` leaves out stays as it is.
   * Undoable, and persisted with the construction. Setting what the object
   * already has is a no-op.
   */
  setLineStyle(idOrLabel: string, style: LineStyle): void {
    const object = this.getObject(idOrLabel);
    if (!hasLineStyle(object)) {
      throw new Error(`"${object.label}" is a ${object.kind} — it has no line style`);
    }
    const next: LineStyle = { ...object.lineStyle };
    if (style.dash) next.dash = style.dash;
    if (style.width) next.width = style.width;
    if (style.color) next.color = style.color;
    if (next.dash && !LINE_DASHES.includes(next.dash)) {
      throw new Error(`Unknown line type "${next.dash}"`);
    }
    if (next.width && !LINE_WIDTHS.includes(next.width)) {
      throw new Error(`Unknown line width "${next.width}"`);
    }
    if (next.color && !LINE_COLORS.includes(next.color)) {
      throw new Error(`Unknown line color "${next.color}"`);
    }
    // Defaults are not stored.
    if (next.dash === 'solid') delete next.dash;
    if (next.width === 'normal') delete next.width;
    if (next.color === defaultLineColor(object)) delete next.color;
    const { dash, width, color } = object.lineStyle ?? {};
    if (next.dash === dash && next.width === width && next.color === color) return;
    this.recordMutation();
    if (next.dash || next.width || next.color) {
      object.lineStyle = next;
    } else {
      delete object.lineStyle;
    }
    this.notify();
  }

  /**
   * Set what is written at a measured angle, how it is marked and/or how
   * large the arc is (rounded, and kept within `ANGLE_RADIUS`); what `style`
   * leaves out stays as it is. A `text` is shown as the label, a blank one
   * brings back the default. Undoable, and persisted.
   */
  setAngleStyle(idOrLabel: string, style: AngleStyle): void {
    const object = this.getObject(idOrLabel);
    if (object.measurement !== 'angle') throw new Error(`"${object.label}" is not a measured angle`);
    const current = object.angleStyle ?? {};
    const mark = style.mark ?? current.mark ?? 'auto';
    // One line, as it is saved in one.
    const text = (style.text ?? current.text ?? '').replace(/\s+/g, ' ');
    let label = style.label ?? (style.text === undefined ? current.label : 'text') ?? 'auto';
    if (label === 'text' && text.trim() === '') label = 'auto';
    const wanted = style.radius ?? current.radius ?? ANGLE_RADIUS.default;
    if (!ANGLE_LABELS.includes(label)) throw new Error(`Unknown angle label "${label}"`);
    if (!ANGLE_MARKS.includes(mark)) throw new Error(`Unknown angle mark "${mark}"`);
    if (!Number.isFinite(wanted)) throw new Error('The radius of an angle must be a finite number');
    const radius = Math.min(Math.max(Math.round(wanted), ANGLE_RADIUS.min), ANGLE_RADIUS.max);
    // Defaults are not stored.
    const next: AngleStyle = {};
    if (label !== 'auto') next.label = label;
    if (label === 'text') next.text = text;
    if (mark !== 'auto') next.mark = mark;
    if (radius !== ANGLE_RADIUS.default) next.radius = radius;
    if (
      next.label === current.label &&
      next.text === current.text &&
      next.mark === current.mark &&
      next.radius === current.radius
    ) {
      return;
    }
    this.recordMutation();
    if (next.label || next.mark || next.radius) {
      object.angleStyle = next;
    } else {
      delete object.angleStyle;
    }
    this.notify();
  }

  /**
   * Remove an object and cascade-delete everything that depends on it
   * (transitive dependents), matching GeoGebra's behavior.
   */
  removeObject(idOrLabel: string): void {
    const object = this.getObject(idOrLabel);
    const doomed = [object.id, ...this.graph.downstreamOf(object.id)].reverse();
    this.recordMutation();
    for (const id of doomed) {
      const target = this.objects.get(id);
      if (!target) continue;
      this.graph.removeNode(id);
      this.objects.delete(id);
      if (this.byLabel.get(target.label) === id) {
        this.byLabel.delete(target.label);
      }
    }
    this.notify();
  }

  /** One-off evaluation against all current objects (calculator style). */
  evaluate(expression: string): unknown {
    return evaluateExpression(desugarPipes(expression), this.buildScope([...this.byLabel.keys()]));
  }

  /** Evaluate a function object at `x`. */
  evalFunction(idOrLabel: string, x: number): unknown {
    const object = this.getObject(idOrLabel);
    if (object.kind !== 'function') {
      throw new Error(`"${object.label}" is not a function`);
    }
    const definition = object.value as FunctionValue;
    const scope = this.functionScope(object);
    scope[definition.variable] = x;
    return evaluateExpression(definition.expression, scope);
  }

  // -------------------------------------------------------------------------
  // Planning (define/update share this)
  // -------------------------------------------------------------------------

  private planObject(
    parsed: ParsedDefinition,
    selfLabel: string,
    options: DefineOptions = {},
  ): ObjectPlan {
    // CAS command?
    const casMatch = CAS_PATTERN.exec(parsed.rhs);
    if (casMatch) {
      const command = casMatch[1] as CasCommand;
      const argument = casMatch[2].trim();
      const plan = this.planCasCommand(parsed, command, argument, selfLabel);
      return {
        kind: 'function',
        value: { kind: 'function', variable: plan.variable, expression: plan.expression },
        deps: plan.deps,
        cas: plan.cas,
      };
    }
    const commandWord = CAS_WORD_PATTERN.exec(parsed.rhs);
    if (commandWord) {
      throw new Error(
        `CAS command "${commandWord[1]}" must be the whole definition, e.g. g(x) = ${commandWord[1]}(f)`,
      );
    }

    const deps = this.extractDeps(parsed.rhs, selfLabel, parsed.variable);
    this.validateSymbols(parsed.rhs, selfLabel, parsed.variable);

    if (parsed.kind === 'function') {
      return {
        kind: 'function',
        value: {
          kind: 'function',
          variable: parsed.variable as string,
          expression: parsed.rhs,
        },
        deps,
      };
    }

    // A slider declaration (`Slider(value, min, max, step)`): a number
    // object with a user-controlled value — the canvas draws a slider
    // widget for it and `setSliderValue` moves it. The value is free (set
    // by the user), so the declaration must not reference other objects:
    // all four arguments are plain numeric literals.
    const sliderMatch = SLIDER_PATTERN.exec(parsed.rhs);
    if (sliderMatch) {
      const [, valueText, minText, maxText, stepText] = sliderMatch;
      for (const text of [valueText, minText, maxText, stepText]) {
        if (!NUMBER_TEXT_PATTERN.test(text.trim())) {
          throw new Error(
            'Slider: expected four numbers — Slider(value, min, max, step), all literals',
          );
        }
      }
      const value = Number(valueText);
      const min = Number(minText);
      const max = Number(maxText);
      const step = Number(stepText);
      if (![value, min, max, step].every(Number.isFinite)) {
        throw new Error('Slider: all arguments must be finite numbers');
      }
      if (min >= max) {
        throw new Error(`Slider: min (${min}) must be smaller than max (${max})`);
      }
      if (step <= 0) {
        throw new Error(`Slider: step must be positive (got ${step})`);
      }
      // The start value is clamped into the limits — it is typed, not
      // dragged, so it is not snapped to the step grid.
      const start = Math.min(max, Math.max(min, value));
      return { kind: 'number', value: start, deps: [], slider: { min, max, step } };
    }

    // An indexed intersection (`Intersection(a, b)[n]`) is a point that
    // exists exactly while its intersection point exists. Evaluated
    // specially: a missing index yields a nonexistent point instead of
    // mathjs's "index out of range" error, so dragging the geometry
    // through a non-intersecting configuration never breaks the kernel.
    const indexed = INDEXED_INTERSECTION_PATTERN.exec(parsed.rhs);
    if (indexed) {
      const value = deps.some((dep) => this.isNullValued(dep))
        ? null
        : this.evalIndexedIntersection(indexed[1], Number(indexed[2]), deps);
      return { kind: 'point', value, deps };
    }

    // A dependency that does not exist (yet): the new object cannot be
    // evaluated. Its kind follows from the syntax, and it is created
    // nonexistent — recomputation brings it to life when the dependency
    // does.
    const nonexistent = (): ObjectPlan => ({
      kind: resultKind(parsed.rhs, (label) =>
        this.byLabel.has(label) ? this.getObject(label).kind : undefined,
      ),
      value: null,
      deps,
      measurement: measurementKind(parsed.rhs, 'number'),
    });
    if (deps.some((dep) => this.isNullValued(dep))) return nonexistent();

    let value: ObjectValue | null;
    let kind: ObjectKind;
    try {
      value = this.evaluateRhs(parsed.rhs, deps);
      // A bare Intersection whose result is nothing at all (parallel
      // lines): the object exists, but has no value until they meet.
      kind = value === null ? 'point' : inferKind(value);
    } catch (err) {
      if (options.allowDegenerate && deps.length > 0 && !isUsageError(err)) return nonexistent();
      throw err;
    }
    // A bare measurement call (`Distance(...)` / `Angle(...)` /
    // `Area(...)`) marks the number object as a measurement, so the
    // renderer can draw its mark. The measured geometry is recovered from
    // `deps` at render time.
    return {
      kind,
      value,
      deps,
      measurement: measurementKind(parsed.rhs, kind),
    };
  }

  /**
   * Plan a CAS command. Two forms:
   * - target form: the whole argument is a function label (`Derivative(f)`)
   * - literal form: an expression (`Derivative(x^2 + A.x)`), whose object
   *   references are substituted with placeholders.
   */
  private planCasCommand(
    parsed: ParsedDefinition,
    command: CasCommand,
    argument: string,
    selfLabel: string,
  ): { expression: string; variable: string; deps: string[]; cas: CasMetadata } {
    if (argument === selfLabel) {
      throw new Error(`CAS: "${selfLabel}" cannot reference itself`);
    }
    const nested = CAS_WORD_PATTERN.exec(argument);
    if (nested) {
      throw new Error(`CAS commands cannot be nested ("${nested[1]}" inside "${command}")`);
    }

    const target = this.byLabel.has(argument) ? this.getObject(argument) : null;

    if (target && target.kind === 'function') {
      const derived = this.deriveFromTarget(command, target);
      return {
        expression: derived.expression,
        variable: derived.variable,
        deps: [target.label],
        cas: { command, targetLabel: target.label, placeholders: derived.placeholders },
      };
    }
    if (target) {
      throw new Error(`CAS command ${command}: "${target.label}" is not a function`);
    }

    // Literal form: substitute object references with fresh placeholders.
    const variable = parsed.variable ?? 'x';
    const symbols = new Map<string, string>();
    const placeholders: CasPlaceholder[] = [];
    const deps: string[] = [];
    for (const ref of findRefs(argument)) {
      if (ref.label === variable || ref.label === selfLabel) continue;
      const object = this.byLabel.has(ref.label) ? this.getObject(ref.label) : null;
      if (!object) continue; // built-in or unknown symbol — algebrite decides
      this.validateCasRef(ref.label, ref.prop, command);
      const key = ref.prop === null ? ref.label : `${ref.label}.${ref.prop}`;
      const symbol = this.nextPlaceholderSymbol();
      symbols.set(key, symbol);
      placeholders.push({ symbol, ref: key });
      deps.push(ref.label);
    }

    const substituted = substituteRefs(argument, symbols);
    const expression = runCasCommand(command, substituted, variable);
    return {
      expression,
      variable,
      deps: [...new Set(deps)],
      cas: { command, placeholders },
    };
  }

  /**
   * Run a CAS command on a target function's current expression. The
   * target's expression may still contain raw object references (`A.x`) or
   * inherited placeholders (CAS of CAS); both are handled here so the
   * result stays resolvable at evaluation time.
   */
  private deriveFromTarget(
    command: CasCommand,
    target: GeoObject,
  ): { expression: string; variable: string; placeholders: CasPlaceholder[] } {
    const definition = target.value as FunctionValue;
    const variable = definition.variable;

    // Substitute raw object references the target's expression may contain.
    const symbols = new Map<string, string>();
    const fresh: CasPlaceholder[] = [];
    for (const ref of findRefs(definition.expression)) {
      if (ref.label === variable) continue;
      const object = this.byLabel.has(ref.label) ? this.getObject(ref.label) : null;
      if (!object) continue; // placeholder symbols or built-ins
      this.validateCasRef(ref.label, ref.prop, command);
      const key = ref.prop === null ? ref.label : `${ref.label}.${ref.prop}`;
      const symbol = this.nextPlaceholderSymbol();
      symbols.set(key, symbol);
      fresh.push({ symbol, ref: key });
    }

    const substituted = substituteRefs(definition.expression, symbols);
    const expression = runCasCommand(command, substituted, variable);

    // Inherit mappings for placeholders carried over from the target.
    const inherited = (target.cas?.placeholders ?? []).filter((placeholder) =>
      new RegExp(`\\b${placeholder.symbol}\\b`).test(expression),
    );

    return { expression, variable, placeholders: [...fresh, ...inherited] };
  }

  private validateCasRef(label: string, prop: string | null, command: CasCommand): void {
    const object = this.getObject(label);
    const key = prop === null ? label : `${label}.${prop}`;
    if (object.kind === 'function') {
      throw new Error(`CAS: cannot reference function "${label}" inside a ${command} expression`);
    }
    if (prop === null) {
      if (object.kind === 'point') {
        throw new Error(`CAS: point "${label}" needs a coordinate (use ${label}.x or ${label}.y)`);
      }
      return; // numbers and other scalars are fine
    }
    if (object.kind !== 'point' || (prop !== 'x' && prop !== 'y')) {
      throw new Error(`CAS: "${key}" is not a point coordinate`);
    }
  }

  /** Re-derive every CAS object whose target is `changedLabel` (chains). */
  private rederiveCas(changedLabel: string): void {
    for (const object of [...this.objects.values()]) {
      const cas = object.cas;
      if (!cas?.targetLabel || cas.targetLabel !== changedLabel) continue;
      const targetId = this.byLabel.get(changedLabel);
      const target = targetId ? this.objects.get(targetId) : undefined;
      if (!target || target.kind !== 'function') continue;
      const derived = this.deriveFromTarget(cas.command, target);
      object.value = { kind: 'function', variable: derived.variable, expression: derived.expression };
      object.cas = { ...cas, placeholders: derived.placeholders };
      this.rederiveCas(object.label); // CAS of CAS chains
    }
  }

  // -------------------------------------------------------------------------
  // Evaluation
  // -------------------------------------------------------------------------

  private evaluateRhs(rhs: string, deps: string[]): ObjectValue | null {
    const indexed = INDEXED_INTERSECTION_PATTERN.exec(rhs);
    if (indexed) {
      return this.evalIndexedIntersection(indexed[1], Number(indexed[2]), deps);
    }
    return evaluateExpression(rhs, this.buildScope(deps)) as ObjectValue | null;
  }

  /**
   * The n-th (1-based) point of `Intersection(args)` — or `null` when it
   * does not exist (the objects do not meet, or meet in fewer points).
   * The inner intersection is evaluated through mathjs like any other
   * expression; only the indexing is intercepted, because mathjs turns a
   * missing index into an "index out of range" error instead of a value.
   */
  private evalIndexedIntersection(
    argsSource: string,
    index: number,
    deps: string[],
  ): Point2 | null {
    const candidates = evaluateExpression(
      `IntersectionCandidates(${argsSource})`,
      this.buildScope(deps),
    ) as (Point2 | null)[];
    return candidates[index - 1] ?? null;
  }

  private buildScope(deps: string[]): Record<string, unknown> {
    const scope: Record<string, unknown> = {};
    for (const label of deps) {
      const id = this.byLabel.get(label);
      if (id === undefined) continue;
      const object = this.objects.get(id);
      if (object) scope[label] = this.scopeValue(object);
    }
    return scope;
  }

  /** Function objects become callable closures so they can compose. */
  private scopeValue(object: GeoObject): unknown {
    if (object.kind === 'function') {
      const definition = object.value as FunctionValue;
      return (x: number): number => {
        const scope = this.functionScope(object);
        scope[definition.variable] = x;
        return evaluateExpression(definition.expression, scope) as number;
      };
    }
    return object.value;
  }

  /** Scope for evaluating a function object: deps + CAS placeholders. */
  private functionScope(object: GeoObject): Record<string, unknown> {
    const scope = this.buildScope(object.deps);
    if (object.cas) {
      for (const { symbol, ref } of object.cas.placeholders) {
        scope[symbol] = this.resolveRef(ref);
      }
    }
    return scope;
  }

  /** Resolve a CAS placeholder reference like `A.x` or `r` to its value. */
  private resolveRef(ref: string): unknown {
    const dot = ref.indexOf('.');
    const label = dot === -1 ? ref : ref.slice(0, dot);
    const object = this.getObject(label);
    if (dot === -1) return object.value;
    const prop = ref.slice(dot + 1);
    const value = object.value;
    if (value !== null && typeof value === 'object' && prop in value) {
      return (value as unknown as Record<string, unknown>)[prop];
    }
    throw new Error(`Cannot resolve CAS reference "${ref}"`);
  }

  /**
   * Recompute everything that depends on `rootId`. An object whose geometry
   * became degenerate (the center of a circle through three points that are
   * now collinear) does not exist until the geometry recovers, like a
   * missing intersection. With `strict`, a dependent that cannot be built on
   * the new kind of object at all is an error; only a redefinition can cause
   * that.
   */
  private recomputeDownstream(rootId: string, strict = false): void {
    for (const id of this.graph.downstreamOf(rootId)) {
      const object = this.objects.get(id);
      if (!object || object.kind === 'function') continue; // functions are lazy
      // Nonexistence propagates: an object that depends on something that
      // does not exist (a missing intersection point) does not exist
      // either — without evaluating, and without erroring. It springs back
      // to life when the dependency does (topological order guarantees the
      // dependencies are already up to date here).
      if (object.deps.some((dep) => this.isNullValued(dep))) {
        object.value = null;
        continue;
      }
      try {
        const value = this.evaluateRhs(object.rhs, object.deps);
        if (value !== null) object.kind = inferKind(value);
        object.value = value;
      } catch (err) {
        if (strict && isUsageError(err)) {
          const reason = err instanceof Error ? err.message : String(err);
          throw new Error(`"${object.label}" depends on this object — ${reason}`);
        }
        object.value = null;
      }
    }
  }

  /** True if the object behind `label` exists but currently has no value. */
  private isNullValued(label: string): boolean {
    const id = this.byLabel.get(label);
    return id !== undefined && this.objects.get(id)?.value === null;
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  /** Record the pre-change state for undo (once per transaction). */
  private recordMutation(): void {
    if (this.transactionActive) {
      this.transactionChanged = true;
      return;
    }
    this.undoStack.push(this.snapshot());
    this.trimHistory();
    this.redoStack = [];
  }

  private trimHistory(): void {
    while (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
  }

  private snapshot(): KernelSnapshot {
    return {
      objects: structuredClone([...this.objects.values()]),
      byLabel: new Map(this.byLabel),
      graph: this.graph.toSnapshot(),
      nextId: this.nextId,
      nextPlaceholderId: this.nextPlaceholderId,
    };
  }

  private restore(snap: KernelSnapshot): void {
    this.objects.clear();
    // Clone on the way back in, so snapshots stay immutable.
    for (const object of structuredClone(snap.objects)) {
      this.objects.set(object.id, object);
    }
    this.byLabel.clear();
    for (const [label, id] of snap.byLabel) {
      this.byLabel.set(label, id);
    }
    this.graph.restoreSnapshot(snap.graph);
    this.nextId = snap.nextId;
    this.nextPlaceholderId = snap.nextPlaceholderId;
  }

  private extractDeps(rhs: string, selfLabel: string, variable: string | null): string[] {
    return extractDependencies(rhs, this.byLabel.keys(), this.exclusions(selfLabel, variable));
  }

  private validateSymbols(rhs: string, selfLabel: string, variable: string | null): void {
    const unknown = findUndefinedSymbols(rhs, this.byLabel.keys(), this.exclusions(selfLabel, variable));
    if (unknown.length > 0) {
      const names = unknown.map((symbol) => `"${symbol}"`).join(', ');
      throw new Error(`Undefined symbol${unknown.length > 1 ? 's' : ''} in definition: ${names}`);
    }
  }

  private exclusions(selfLabel: string, variable: string | null): string[] {
    const exclude = [selfLabel];
    if (variable !== null) exclude.push(variable);
    return exclude;
  }

  /** Globally unique placeholder symbols (zzq1, zzq2, ...). */
  private nextPlaceholderSymbol(): string {
    return `zzq${this.nextPlaceholderId++}`;
  }

  private nextAutoLabel(rhs: string): string {
    // Curves (lines, segments, circles) get lowercase letters; angles get
    // Greek letters; points, numbers and functions keep the capital scheme.
    let letters = AUTO_LABEL_LETTERS;
    if (CURVE_RHS_PATTERN.test(rhs)) {
      letters = AUTO_LABEL_CURVE_LETTERS;
    } else if (ANGLE_RHS_PATTERN.test(rhs)) {
      letters = AUTO_LABEL_GREEK_LETTERS;
    }
    for (const letter of letters) {
      if (!this.byLabel.has(letter)) return letter;
    }
    let n = 1;
    while (this.byLabel.has(`auto${n}`)) n++;
    return `auto${n}`;
  }

  /**
   * Rename an object. Every reference to the old label — definitions,
   * dependency lists, function expressions and CAS metadata (targets and
   * placeholder refs) — is rewritten, so the whole construction keeps
   * working under the new name. The rename is undoable.
   *
   * Throws if the new label is invalid or already taken.
   */
  rename(idOrLabel: string, newLabel: string): GeoObject {
    const object = this.getObject(idOrLabel);
    assertValidLabel(newLabel);
    if (newLabel === object.label) return object;
    this.assertLabelAvailable(newLabel);

    const oldLabel = object.label;
    const rewrite = (text: string): string => renameReferences(text, oldLabel, newLabel);

    // The new name must not already mean something else in a definition: the
    // variable of a function (`f(x) = a * x` with a → x) or a built-in
    // (`y = e + 1` with a → e).
    for (const other of this.objects.values()) {
      const variable = other.kind === 'function' ? (other.value as FunctionValue).variable : null;
      if (variable === newLabel || extractDependencies(other.rhs, [newLabel]).length > 0) {
        throw new Error(`"${newLabel}" already has a meaning in the definition of "${other.label}"`);
      }
    }

    // Everything that references the old label: direct dependents plus CAS
    // objects whose target is the renamed object.
    const referencing = [...this.objects.values()].filter(
      (other) =>
        other.id !== object.id &&
        (other.deps.includes(oldLabel) || other.cas?.targetLabel === oldLabel),
    );

    this.recordMutation();

    // The renamed object itself (its definition carries the old label on
    // the left-hand side; its rhs cannot reference itself).
    object.label = newLabel;
    object.definition = rewrite(object.definition);

    for (const other of referencing) {
      other.definition = rewrite(other.definition);
      other.rhs = rewrite(other.rhs);
      if (other.kind === 'function') {
        const definition = other.value as FunctionValue;
        other.value = { ...definition, expression: rewrite(definition.expression) };
      }
      other.deps = other.deps.map((dep) => (dep === oldLabel ? newLabel : dep));
      if (other.cas) {
        other.cas = {
          ...other.cas,
          targetLabel: other.cas.targetLabel === oldLabel ? newLabel : other.cas.targetLabel,
          placeholders: other.cas.placeholders.map(({ symbol, ref }) => ({
            symbol,
            ref: rewrite(ref),
          })),
        };
      }
    }

    this.byLabel.delete(oldLabel);
    this.byLabel.set(newLabel, object.id);
    this.notify();
    return object;
  }

  private assertLabelAvailable(label: string): void {
    if (this.byLabel.has(label)) {
      throw new Error(`An object named "${label}" already exists`);
    }
  }

  private notify(): void {
    this.version++;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}

function inferKind(value: unknown): ObjectKind {
  if (isPoint(value)) return 'point';
  if (isLine(value)) return 'line';
  if (isSegment(value)) return 'segment';
  if (isCircle(value)) return 'circle';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value) && value.every(isPoint)) return 'points';
  throw new Error(`Unsupported result type in definition: ${String(value)}`);
}

/**
 * The number of candidate intersection points a bare `Intersection(a, b)`
 * definition creates: two for pairs involving a circle (line∩circle,
 * circle∩circle, segment∩circle — a line or segment can miss a circle
 * entirely), one for line∩line, segment∩line and segment∩segment.
 * Throws for unsupported combinations (non-geometry arguments).
 */
function intersectionCandidateCount(kinds: ObjectKind[]): number {
  const isCurve = (kind: ObjectKind): boolean =>
    kind === 'line' || kind === 'segment' || kind === 'circle';
  if (kinds.length !== 2 || !kinds.every(isCurve)) {
    throw new Error('Intersection: supported for lines, segments and circles');
  }
  return kinds.includes('circle') ? 2 : 1;
}

/**
 * True for a mistake in a definition (an argument of the wrong type or a
 * wrong number of them), as opposed to geometry that happens to be
 * degenerate — see `expectFinite` in geometry.ts.
 */
function isUsageError(err: unknown): boolean {
  return err instanceof TypeError || (err instanceof Error && err.name === 'ArgumentsError');
}

/**
 * The measurement kind a bare `Distance(...)` / `Angle(...)` /
 * `Area(...)` definition marks (see {@link MEASUREMENT_PATTERN}), if any
 * — restricted to number objects, so a non-number kind never picks up a
 * measurement mark.
 */
function measurementKind(
  rhs: string,
  kind: ObjectKind,
): 'length' | 'angle' | 'area' | undefined {
  if (kind !== 'number') return undefined;
  const match = MEASUREMENT_PATTERN.exec(rhs);
  if (!match) return undefined;
  if (match[1] === 'Angle') return 'angle';
  if (match[1] === 'Area') return 'area';
  return 'length';
}