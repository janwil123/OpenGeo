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
 * CAS integration (via algebrite): symbolic differentiation, integration,
 * simplification, expansion and factorization for kernel expressions.
 *
 * Object references (`A.x` point coordinates, number objects) are replaced
 * with placeholder symbols before the expression is handed to algebrite,
 * and resolved back to their *current* values at evaluation time — so CAS
 * results stay reactive when the underlying objects move.
 */

import algebrite from 'algebrite';

/** CAS commands understood by the kernel's input language. */
export const CAS_COMMANDS = ['Derivative', 'Integral', 'Simplify', 'Expand', 'Factor'] as const;

export type CasCommand = (typeof CAS_COMMANDS)[number];

/** Matches a complete CAS command definition body: `Derivative(f)`. */
export const CAS_PATTERN = /^\s*(Derivative|Integral|Simplify|Expand|Factor)\s*\(([\s\S]+)\)\s*$/;

/** Matches any CAS command word anywhere (used for friendly error messages). */
export const CAS_WORD_PATTERN = /\b(Derivative|Integral|Simplify|Expand|Factor)\b/;

/** A placeholder symbol standing in for an object reference. */
export interface CasPlaceholder {
  /** Placeholder symbol appearing in the CAS output expression. */
  symbol: string;
  /** Original reference, e.g. `A.x` or `r`. */
  ref: string;
}

/** An object reference found in an expression: `Label` or `Label.prop`. */
export interface ExpressionRef {
  label: string;
  prop: string | null;
}

/**
 * Reference syntax: a label (Latin or Greek letters, digits, underscores)
 * optionally followed by `.prop` (e.g. `A.x`). A reference is surrounded by
 * non-label characters — plain `\b` cannot express that, because Greek
 * letters are not `\w` characters. Labels contain no regex-special
 * characters, so no escaping is needed.
 */
const REF_LABEL =
  '[A-Za-z_\\u0391-\\u03A9\\u03B1-\\u03C9][A-Za-z0-9_\\u0391-\\u03A9\\u03B1-\\u03C9]*';
const REF_PATTERN = new RegExp(
  `(?<![A-Za-z0-9_\\u0391-\\u03A9\\u03B1-\\u03C9])(${REF_LABEL})(?:\\.([A-Za-z_][A-Za-z0-9_]*))?`,
  'g',
);

/**
 * Find all `Label` / `Label.prop` references in an expression (syntax
 * level — the caller decides which are real objects). Deduplicated, in
 * order of appearance.
 */
export function findRefs(expression: string): ExpressionRef[] {
  const refs: ExpressionRef[] = [];
  const seen = new Set<string>();
  for (const match of expression.matchAll(REF_PATTERN)) {
    const label = match[1];
    const prop = match[2] ?? null;
    const key = prop === null ? label : `${label}.${prop}`;
    if (!seen.has(key)) {
      seen.add(key);
      refs.push({ label, prop });
    }
  }
  return refs;
}

/**
 * Replace the references listed in `symbols` (keys: `Label` or
 * `Label.prop`) with their placeholder symbols. Everything else is left
 * untouched (algebrite treats unknown symbols as constants).
 */
export function substituteRefs(expression: string, symbols: Map<string, string>): string {
  return expression.replace(REF_PATTERN, (match: string, label: string, prop?: string) => {
    const key = prop ? `${label}.${prop}` : label;
    return symbols.get(key) ?? match;
  });
}

/**
 * Run a CAS command on an expression. Returns a mathjs-compatible
 * expression string (algebrite's canonical output syntax).
 */
export function runCasCommand(command: CasCommand, expression: string, variable: string): string {
  switch (command) {
    case 'Derivative':
      return algebrite.derivative(expression, variable).toString();
    case 'Integral':
      return algebrite.integral(expression, variable).toString();
    case 'Simplify':
      return algebrite.simplify(expression).toString();
    case 'Expand':
      return algebrite.expand(expression).toString();
    case 'Factor':
      return algebrite.factor(expression).toString();
  }
}