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
import {
  assertValidLabel,
  evaluateExpression,
  extractDependencies,
  findUndefinedSymbols,
  parseDefinition,
  type ParsedDefinition,
} from './parser.js';
import { isCircle, isLine, isPoint, isSegment } from './geometry.js';
import type { CasMetadata, FunctionValue, GeoObject, ObjectKind, ObjectValue } from './types.js';

/** Letters used for auto-generated point labels (E, I, O skipped: reserved/ambiguous). */
const AUTO_LABEL_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('');

/**
 * Letters used for auto-generated curve labels (lines, segments, circles):
 * lowercase, with the same E/I/O skips (e = Euler's number, i = imaginary
 * unit, o = origin) plus the general convention that curves get small
 * letters while points get capital ones.
 */
const AUTO_LABEL_CURVE_LETTERS = 'abcdefghjklmnpqrstuvwxyz'.split('');

/**
 * Letters used for angle auto labels: Greek, skipping the Latin-confusable
 * ι/υ/ο and the reserved constant π (same spirit as the E/I/O skips above).
 */
const AUTO_LABEL_GREEK_LETTERS = 'αβγδεζηθκλμνξρστφχψω'.split('');

/** Rhs heads that produce a curve → lowercase auto label; everything else (points, numbers, ...) stays uppercase. */
const CURVE_RHS_PATTERN = /^(Line|Segment|Circle)\s*\(/;

/** Rhs head that produces an angle measurement → Greek auto label. */
const ANGLE_RHS_PATTERN = /^Angle\s*\(/;

/**
 * A bare measurement call — the whole definition is `Distance(...)` or
 * `Angle(...)` with simple (parenthesis-free) arguments. Marks the resulting
 * number object as a measurement for canvas rendering; composite expressions
 * (`2 * Distance(s)`, ...) stay plain numbers.
 */
const MEASUREMENT_PATTERN = /^\s*(Distance|Angle)\s*\([^()]*\)\s*$/;

/**
 * A bare `Intersection(a, b)` call — the whole definition. When the
 * intersection yields a point *list* (line∩circle, circle∩circle), the
 * definition creates one point object per point instead of a single list
 * object, so the points are named and managed independently.
 */
const INTERSECTION_PATTERN = /^\s*Intersection\s*\([^()]*\)\s*$/;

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
  value: ObjectValue;
  deps: string[];
  cas?: CasMetadata;
  measurement?: 'length' | 'angle';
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
   * circle∩circle) creates one point object per intersection point, named
   * independently (the first takes the explicit or auto label, the rest get
   * auto labels); the method returns the first created object. An
   * intersection that does not exist throws.
   */
  define(input: string): GeoObject {
    const parsed = parseDefinition(input);
    const label = parsed.label ?? this.nextAutoLabel(parsed.rhs);
    this.assertLabelAvailable(label);

    // A bare Intersection with a point-list result creates one point object
    // per point (see defineIntersectionPoints). line∩line yields a single
    // point and goes through the ordinary path below.
    if (INTERSECTION_PATTERN.test(parsed.rhs)) {
      const created = this.defineIntersectionPoints(parsed, label);
      if (created) return created[0];
    }

    const plan = this.planObject(parsed, label);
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
   * (line∩circle, circle∩circle) — one object per point, each defined as
   * `Intersection(a, b)[n]` so the stored definitions replay through the
   * ordinary single-object path — or null when the intersection is a single
   * point (line∩line), which the caller handles normally. Throws when the
   * objects do not intersect: an intersection that does not exist defines
   * nothing.
   */
  private defineIntersectionPoints(
    parsed: ParsedDefinition,
    firstLabel: string,
  ): GeoObject[] | null {
    const deps = this.extractDeps(parsed.rhs, firstLabel, parsed.variable);
    this.validateSymbols(parsed.rhs, firstLabel, parsed.variable);
    const result = this.evaluateRhs(parsed.rhs, deps);
    if (!Array.isArray(result)) return null; // line∩line: a single point
    if (result.length === 0) {
      throw new Error('Intersection: the objects do not intersect');
    }

    // One mutation (one undo step) for all created points.
    this.recordMutation();
    const created: GeoObject[] = [];
    let label = firstLabel;
    for (let i = 0; i < result.length; i++) {
      // The first point is registered before the next auto label is drawn,
      // so the labels cannot collide.
      if (i > 0) label = this.nextAutoLabel(`${parsed.rhs}[${i + 1}]`);
      const rhs = `${parsed.rhs}[${i + 1}]`;
      const plan = this.planObject(
        { kind: 'expression', label: null, rhs, variable: null },
        label,
      );
      const object: GeoObject = {
        id: `obj_${this.nextId++}`,
        label,
        kind: plan.kind,
        definition: `${label} = ${rhs}`,
        rhs,
        deps: plan.deps,
        value: plan.value,
      };
      this.objects.set(object.id, object);
      this.byLabel.set(label, object.id);
      this.graph.addNode(object.id);
      for (const dep of plan.deps) {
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

    // All validation passed — mutate.
    this.recordMutation();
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
    for (const dep of plan.deps) {
      this.graph.addDependency(object.id, this.byLabel.get(dep)!);
    }

    this.recomputeDownstream(object.id);
    this.rederiveCas(object.label);
    this.notify();
    return object;
  }

  /**
   * Move a **free** point (the interaction-layer primitive from the
   * architecture doc): recomputes every downstream object in topological
   * order. Dependent points are fixed by their definition and cannot be
   * moved — use {@link Kernel.update} to redefine them instead.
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
    return evaluateExpression(expression, this.buildScope([...this.byLabel.keys()]));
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

  private planObject(parsed: ParsedDefinition, selfLabel: string): ObjectPlan {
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

    const value = this.evaluateRhs(parsed.rhs, deps);
    const kind = inferKind(value);
    // A bare measurement call (`Distance(...)` / `Angle(...)`) marks the
    // number object as a measurement, so the renderer can draw its mark.
    // The measured geometry is recovered from `deps` at render time.
    const measurementMatch =
      kind === 'number' ? MEASUREMENT_PATTERN.exec(parsed.rhs) : null;
    return {
      kind,
      value,
      deps,
      measurement: measurementMatch
        ? measurementMatch[1] === 'Angle'
          ? 'angle'
          : 'length'
        : undefined,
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

  private evaluateRhs(rhs: string, deps: string[]): ObjectValue {
    return evaluateExpression(rhs, this.buildScope(deps)) as ObjectValue;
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

  private recomputeDownstream(rootId: string): void {
    for (const id of this.graph.downstreamOf(rootId)) {
      const object = this.objects.get(id);
      if (!object || object.kind === 'function') continue; // functions are lazy
      object.value = this.evaluateRhs(object.rhs, object.deps);
    }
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
    // A reference is the label surrounded by non-label characters. Plain
    // `\b` cannot express that: Greek letters are not `\w` characters, so
    // `\bα\b` would never match. Labels contain only letters, digits and
    // underscores, so the label itself needs no regex escaping.
    const labelChar = '[A-Za-z0-9_\\u0391-\\u03A9\\u03B1-\\u03C9]';
    const rewrite = (text: string): string =>
      text.replace(
        new RegExp(`(?<!${labelChar})${oldLabel}(?!${labelChar})`, 'g'),
        newLabel,
      );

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