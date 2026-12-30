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
 * The algebraic parser: turns user input into kernel definitions and
 * evaluates expressions with mathjs, extended with the geometric
 * vocabulary (Point, Line, Circle, ...).
 *
 * Dependency extraction walks the mathjs AST instead of using regular
 * expressions, so references are detected reliably (including property
 * access like `A.x` and nested calls).
 */

import { create, all } from 'mathjs';
import {
  angle,
  area,
  bisector,
  circle,
  circumcenter,
  distance,
  foot,
  incenter,
  intersect,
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

const math = create(all);

/** Names reserved for the geometric vocabulary; cannot be used as labels. */
export const GEOMETRY_FUNCTIONS = [
  'Point',
  'Line',
  'Segment',
  'Circle',
  'Midpoint',
  'Distance',
  'Slope',
  'Angle',
  'Area',
  'Foot',
  'Parallel',
  'Perpendicular',
  'Bisector',
  'Incenter',
  'Circumcenter',
  'Projection',
  'Intersection',
  'Slider',
  'Rotate',
] as const;

/**
 * `Slider(value, min, max, step)` evaluates to its value — the kernel
 * attaches the limits as metadata when the definition is planned (see the
 * kernel's `SLIDER_PATTERN`). The arity is checked here so that a
 * mis-declared slider (`Slider(45, 0, 10)`) fails loudly instead of
 * silently becoming a plain number.
 */
function sliderValue(...args: unknown[]): number {
  if (args.length !== 4) {
    throw new Error('Slider: expected four arguments — Slider(value, min, max, step)');
  }
  if (typeof args[0] !== 'number' || !Number.isFinite(args[0] as number)) {
    throw new Error('Slider: expected a numeric value');
  }
  return args[0] as number;
}

math.import(
  {
    Point: point,
    Line: lineThrough,
    Segment: segment,
    Circle: circle,
    Midpoint: midpoint,
    Distance: distance,
    Slope: slope,
    Angle: angle,
    Area: area,
    Foot: foot,
    Parallel: parallel,
    Perpendicular: perpendicular,
    Bisector: bisector,
    Incenter: incenter,
    Circumcenter: circumcenter,
    Projection: projection,
    Intersection: intersect,
    Slider: sliderValue,
    Rotate: rotate,
  },
  { override: true },
);

export type DefinitionKind = 'assignment' | 'function' | 'expression';

export interface ParsedDefinition {
  kind: DefinitionKind;
  /** Explicit label, or null for a bare expression (the kernel auto-labels). */
  label: string | null;
  /** The expression to evaluate. */
  rhs: string;
  /** Bound variable for function definitions, e.g. "x" in `f(x) = x^2`. */
  variable: string | null;
}

/**
 * Label syntax: a letter (Latin or Greek) or underscore, then letters,
 * digits or underscores. Greek letters are allowed so angles can be
 * auto-labelled α, β, γ, … — mathjs parses Greek identifiers natively.
 */
const LABEL_START = 'A-Za-z_\\u0391-\\u03A9\\u03B1-\\u03C9';
const LABEL_BODY = 'A-Za-z0-9_\\u0391-\\u03A9\\u03B1-\\u03C9';
const LABEL_PATTERN = new RegExp(`^[${LABEL_START}][${LABEL_BODY}]*$`);
const FUNCTION_PATTERN = new RegExp(
  `^([${LABEL_START}][${LABEL_BODY}]*)\\s*\\(\\s*([${LABEL_START}][${LABEL_BODY}]*)\\s*\\)\\s*=\\s*([\\s\\S]+)$`,
);
const ASSIGNMENT_PATTERN = new RegExp(`^([${LABEL_START}][${LABEL_BODY}]*)\\s*=\\s*([\\s\\S]+)$`);
/** GeoGebra-style tuple shorthand: `(1, 2)` → `Point(1, 2)`. */
const TUPLE_PATTERN = /^\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)$/;

/**
 * Control characters and Unicode line separators, except tab and newline.
 * They have no place in a definition, and a bare carriage return hidden in
 * a `.geo` file would be taken for a line break by other consumers of the
 * text (TeX ends a comment there).
 */
const FORBIDDEN_CHARACTERS = /[^\P{Cc}\t\n]|[\u2028\u2029]/u;

/**
 * Parse user input into a definition. Supported forms:
 *
 * - `A = Point(1, 2)`   (assignment)
 * - `A = (1, 2)`        (assignment, tuple shorthand)
 * - `f(x) = x^2`        (function)
 * - `Point(1, 2)`       (bare expression — the kernel assigns an auto label)
 */
export function parseDefinition(input: string): ParsedDefinition {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new Error('Empty definition');
  }
  if (FORBIDDEN_CHARACTERS.test(trimmed)) {
    throw new Error('Invalid control character in definition');
  }

  const fn = FUNCTION_PATTERN.exec(trimmed);
  if (fn) {
    const [, label, variable, expression] = fn;
    assertValidLabel(label);
    return { kind: 'function', label, variable, rhs: desugarPipes(expression.trim()) };
  }

  const assign = ASSIGNMENT_PATTERN.exec(trimmed);
  if (assign) {
    const [, label, rhs] = assign;
    assertValidLabel(label);
    return { kind: 'assignment', label, variable: null, rhs: desugarPipes(normalizeRhs(rhs)) };
  }

  return {
    kind: 'expression',
    label: null,
    variable: null,
    rhs: desugarPipes(normalizeRhs(trimmed)),
  };
}

function normalizeRhs(rhs: string): string {
  const trimmed = rhs.trim();
  const tuple = TUPLE_PATTERN.exec(trimmed);
  if (tuple) {
    return `Point(${tuple[1].trim()}, ${tuple[2].trim()})`;
  }
  return trimmed;
}

/**
 * Pipe shorthand: `|AB|` is a segment's length. Two point labels expand to
 * `Distance(A, B)`; a single label expands to `Distance(label)` — a
 * segment's length (`|s|` with `s = Segment(A, B)`). The notation is
 * desugared at the definition boundary, so dependency extraction,
 * reactivity and serialization all see plain `Distance(...)` calls;
 * objects keep the original text as their definition, so the notation
 * survives inline editing and save/load.
 */
const PIPES_PATTERN = /\|\s*([^|]+?)\s*\|/g;

export function desugarPipes(expression: string): string {
  return expression.replace(PIPES_PATTERN, (_match, content: string) => {
    if (/^[A-Z]{2}$/.test(content)) {
      return `Distance(${content[0]}, ${content[1]})`;
    }
    if (LABEL_PATTERN.test(content)) {
      return `Distance(${content})`;
    }
    throw new Error(
      `Invalid pipe notation "|${content}|" — expected two point labels ` +
        `(e.g. |AB|) or a single object label (e.g. |s|)`,
    );
  });
}

/**
 * Validate a user-chosen label: syntax and reserved-name rules. Shared by
 * the definition parser and the kernel's rename command.
 */
export function assertValidLabel(label: string): void {
  if (!LABEL_PATTERN.test(label)) {
    throw new Error(`Invalid label: "${label}"`);
  }
  if ((GEOMETRY_FUNCTIONS as readonly string[]).includes(label)) {
    throw new Error(`"${label}" is a reserved geometry function name`);
  }
}

/**
 * Evaluate an expression with mathjs. `scope` maps labels to object values;
 * scope entries take precedence over built-in names.
 *
 * Expressions are compiled once and cached: rendering samples functions at
 * hundreds of points per frame, and compiled evaluation is ~30x faster than
 * parsing on every call.
 */
interface CompiledExpression {
  evaluate(scope: Record<string, unknown>): unknown;
}

const compiledCache = new Map<string, CompiledExpression>();

export function evaluateExpression(
  expression: string,
  scope: Record<string, unknown> = {},
): unknown {
  let compiled = compiledCache.get(expression);
  if (!compiled) {
    compiled = math.compile(expression) as CompiledExpression;
    compiledCache.set(expression, compiled);
  }
  return compiled.evaluate(scope);
}

/**
 * Collect the labels referenced by an expression, restricted to
 * `knownLabels` — this is what builds the dependency edges. Throws if the
 * expression is not valid syntax.
 */
export function extractDependencies(
  expression: string,
  knownLabels: Iterable<string>,
  exclude: Iterable<string> = [],
): string[] {
  const tree = math.parse(expression);
  const symbols = new Set<string>();
  collectSymbols(tree, symbols);
  const known = new Set(knownLabels);
  const excluded = new Set(exclude);
  const deps: string[] = [];
  for (const symbol of symbols) {
    if (known.has(symbol) && !excluded.has(symbol) && !deps.includes(symbol)) {
      deps.push(symbol);
    }
  }
  return deps;
}

/**
 * Finds symbols in an expression that are neither known labels, excluded
 * names, nor names mathjs itself provides (built-ins and the geometric
 * vocabulary). This yields precise "undefined symbol" errors: mathjs
 * otherwise silently converts unknown symbols into unit-like values, which
 * surface later as confusing type errors.
 */
export function findUndefinedSymbols(
  expression: string,
  knownLabels: Iterable<string>,
  exclude: Iterable<string> = [],
): string[] {
  const tree = math.parse(expression);
  const symbols = new Set<string>();
  collectSymbols(tree, symbols);
  const known = new Set(knownLabels);
  const excluded = new Set(exclude);
  const result: string[] = [];
  for (const symbol of symbols) {
    if (known.has(symbol) || excluded.has(symbol)) continue;
    if (isMathjsName(symbol)) continue;
    result.push(symbol);
  }
  return result;
}

/** JS literals mathjs does not necessarily expose as own properties. */
const JS_LITERALS = new Set(['true', 'false', 'null', 'undefined']);

function isMathjsName(name: string): boolean {
  return JS_LITERALS.has(name) || Object.prototype.hasOwnProperty.call(math, name);
}

function collectSymbols(node: unknown, out: Set<string>): void {
  if (node === null || typeof node !== 'object') return;
  const record = node as Record<string, unknown>;
  if (record.type === 'SymbolNode' && typeof record.name === 'string') {
    out.add(record.name);
  }
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      for (const item of value) collectSymbols(item, out);
    } else {
      collectSymbols(value, out);
    }
  }
}