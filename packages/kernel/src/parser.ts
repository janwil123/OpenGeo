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
  intersectionCandidates,
  lineThrough,
  midpoint,
  parallel,
  perpendicular,
  point,
  projection,
  homothety,
  rotate,
  segment,
  slope,
} from './geometry.js';
import type { ObjectKind } from './types.js';

const math = create(all);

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

/**
 * The geometric vocabulary: every function of the input language with the
 * kind of object it produces. This is the one place to register a new
 * function. (`Intersection` with a circle produces up to two points; see
 * {@link resultKind}.)
 */
const VOCABULARY = {
  Point: { fn: point, kind: 'point' },
  Line: { fn: lineThrough, kind: 'line' },
  Segment: { fn: segment, kind: 'segment' },
  Circle: { fn: circle, kind: 'circle' },
  Midpoint: { fn: midpoint, kind: 'point' },
  Distance: { fn: distance, kind: 'number' },
  Slope: { fn: slope, kind: 'number' },
  Angle: { fn: angle, kind: 'number' },
  Area: { fn: area, kind: 'number' },
  Foot: { fn: foot, kind: 'point' },
  Parallel: { fn: parallel, kind: 'line' },
  Perpendicular: { fn: perpendicular, kind: 'line' },
  Bisector: { fn: bisector, kind: 'line' },
  Incenter: { fn: incenter, kind: 'point' },
  Circumcenter: { fn: circumcenter, kind: 'point' },
  Projection: { fn: projection, kind: 'point' },
  Intersection: { fn: intersect, kind: 'point' },
  Slider: { fn: sliderValue, kind: 'number' },
  Rotate: { fn: rotate, kind: 'point' },
  Homothety: { fn: homothety, kind: 'point' },
} as const satisfies Record<string, { fn: unknown; kind: ObjectKind }>;

/** Names reserved for the geometric vocabulary; cannot be used as labels. */
export const GEOMETRY_FUNCTIONS = Object.keys(VOCABULARY) as (keyof typeof VOCABULARY)[];

math.import(
  {
    ...Object.fromEntries(Object.entries(VOCABULARY).map(([name, { fn }]) => [name, fn])),
    // Internal: what the kernel evaluates for `Intersection(a, b)[n]`.
    IntersectionCandidates: intersectionCandidates,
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
 * Replace every reference to the object `oldLabel` in a definition or
 * expression. Property names stay (`A.x` does not refer to an object `x`),
 * and so does the pipe notation where the new name still fits it:
 * `|AB|` becomes `|PB|` for `P`, but `Distance(P1, B)` for `P1`.
 */
export function renameReferences(text: string, oldLabel: string, newLabel: string): string {
  // Plain `\b` would not do: Greek letters are not `\w` characters. Labels
  // contain no regex-special characters, so no escaping is needed.
  const reference = new RegExp(
    `(?<![${LABEL_BODY}]|\\.\\s*)${oldLabel}(?![${LABEL_BODY}])`,
    'g',
  );
  const rename = (part: string): string => part.replace(reference, newLabel);

  let result = '';
  let end = 0;
  for (const match of text.matchAll(PIPES_PATTERN)) {
    result += rename(text.slice(end, match.index));
    end = match.index + match[0].length;
    const before = desugarPipes(match[0]);
    const after = rename(before);
    const pipes = `|${after.slice('Distance('.length, -1).replace(', ', '')}|`;
    if (after === before) result += match[0];
    else result += LABEL_PATTERN.test(pipes.slice(1, -1)) && desugarPipes(pipes) === after ? pipes : after;
  }
  return result + rename(text.slice(end));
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

/** The parts of a mathjs syntax node that {@link resultKind} looks at. */
interface SyntaxNode {
  type: string;
  name?: string;
  fn?: { name?: string };
  args?: SyntaxNode[];
  content?: SyntaxNode;
  object?: SyntaxNode;
  index?: { isObjectProperty(): boolean };
}

/**
 * The kind of object an expression produces, from its syntax alone — for
 * definitions that cannot be evaluated because something they depend on does
 * not exist at the moment. `kindOf` gives the kind of an object by label.
 */
export function resultKind(
  expression: string,
  kindOf: (label: string) => ObjectKind | undefined,
): ObjectKind {
  const visit = (node: SyntaxNode | undefined): ObjectKind => {
    switch (node?.type) {
      case 'ParenthesisNode':
        return visit(node.content);
      case 'SymbolNode':
        return kindOf(node.name ?? '') ?? 'number';
      case 'AccessorNode': // `A.x` is a number, `I[1]` a point
        return node.index?.isObjectProperty() ? 'number' : 'point';
      case 'FunctionNode': {
        const name = node.fn?.name ?? '';
        if (!Object.hasOwn(VOCABULARY, name)) return 'number';
        if (name === 'Intersection' && node.args?.some((arg) => visit(arg) === 'circle')) {
          return 'points';
        }
        return VOCABULARY[name as keyof typeof VOCABULARY].kind;
      }
      default:
        return 'number';
    }
  };
  return visit(math.parse(expression) as unknown as SyntaxNode);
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