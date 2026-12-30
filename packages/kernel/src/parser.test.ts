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
  evaluateExpression,
  extractDependencies,
  findUndefinedSymbols,
  parseDefinition,
} from './parser.js';

describe('parseDefinition', () => {
  it('rejects control characters other than tab and newline', () => {
    for (const char of ['\r', '\0', '\x0b', '\x0c', '\x1b', '\x7f', '\x85', '\u2028']) {
      expect(() => parseDefinition(`x = 1 # a${char}b`)).toThrow('control character');
    }
    expect(parseDefinition('x =\t1 +\n2').label).toBe('x');
    expect(parseDefinition('x = 1\r\n').rhs).toBe('1');
  });

  it('parses assignments', () => {
    const parsed = parseDefinition('A = Point(1, 2)');
    expect(parsed).toEqual({
      kind: 'assignment',
      label: 'A',
      variable: null,
      rhs: 'Point(1, 2)',
    });
  });

  it('parses assignments with whitespace variations', () => {
    expect(parseDefinition('  L=Line(A,B)  ').label).toBe('L');
    expect(parseDefinition('L = Line(A, B)').rhs).toBe('Line(A, B)');
  });

  it('rewrites tuple shorthand to Point(...)', () => {
    expect(parseDefinition('A = (1, 2)').rhs).toBe('Point(1, 2)');
    expect(parseDefinition('A = ( 1 , 2 )').rhs).toBe('Point(1, 2)');
    // Only two-component tuples without nested parens/commas.
    expect(parseDefinition('A = (1, 2, 3)').rhs).toBe('(1, 2, 3)');
    expect(parseDefinition('A = (f(1), g(2))').rhs).toBe('(f(1), g(2))');
  });

  it('expands pipe notation to Distance(...)', () => {
    // Two point labels: |AB| is the length of the segment from A to B.
    expect(parseDefinition('x = |AB| / |BC|').rhs).toBe('Distance(A, B) / Distance(B, C)');
    expect(parseDefinition('|AB|')).toEqual({
      kind: 'expression',
      label: null,
      variable: null,
      rhs: 'Distance(A, B)',
    });
    // A single label expands to Distance(label) — e.g. a segment's length.
    expect(parseDefinition('x = |s|').rhs).toBe('Distance(s)');
    // Several pipes in one expression; whitespace around labels is trimmed.
    expect(parseDefinition('x = | AB | + 2 * |CD|').rhs).toBe('Distance(A, B) + 2 * Distance(C, D)');
    // Inside function definitions too.
    expect(parseDefinition('f(t) = |AB| * t').rhs).toBe('Distance(A, B) * t');
    // Two lowercase letters are one label, not a point pair.
    expect(parseDefinition('x = |ab|').rhs).toBe('Distance(ab)');
  });

  it('rejects invalid pipe notation', () => {
    expect(() => parseDefinition('x = |x + y|')).toThrow(/pipe notation/i);
    expect(() => parseDefinition('x = |1 + 2|')).toThrow(/pipe notation/i);
    expect(() => parseDefinition('x = |a b|')).toThrow(/pipe notation/i);
  });

  it('parses function definitions', () => {
    const parsed = parseDefinition('f(x) = x^2 + 1');
    expect(parsed).toEqual({
      kind: 'function',
      label: 'f',
      variable: 'x',
      rhs: 'x^2 + 1',
    });
  });

  it('parses bare expressions', () => {
    const parsed = parseDefinition('Point(3, 4)');
    expect(parsed).toEqual({
      kind: 'expression',
      label: null,
      variable: null,
      rhs: 'Point(3, 4)',
    });
  });

  it('rejects empty input', () => {
    expect(() => parseDefinition('   ')).toThrow(/empty/i);
  });

  it('rejects reserved geometry names as labels', () => {
    expect(() => parseDefinition('Point = 5')).toThrow(/reserved/i);
    expect(() => parseDefinition('Circle(x) = x')).toThrow(/reserved/i);
  });
});

describe('extractDependencies', () => {
  const known = ['A', 'B', 'L', 'f', 'r'];

  it('finds referenced known labels', () => {
    expect(extractDependencies('Line(A, B)', known).sort()).toEqual(['A', 'B']);
    expect(extractDependencies('Midpoint(A, B)', known)).toEqual(['A', 'B']);
  });

  it('ignores unknown symbols and built-ins', () => {
    expect(extractDependencies('sin(x) + pi * Z', known)).toEqual([]);
    expect(extractDependencies('2 + 2', known)).toEqual([]);
  });

  it('detects property access like A.x', () => {
    expect(extractDependencies('x^2 + A.x * x + B.y', known).sort()).toEqual(['A', 'B']);
  });

  it('respects exclusions (self label and function variable)', () => {
    expect(extractDependencies('x^2 + A.x', known, ['f', 'x'])).toEqual(['A']);
    expect(extractDependencies('A + B', known, ['A'])).toEqual(['B']);
  });

  it('returns each dependency once', () => {
    expect(extractDependencies('A + A * A', known)).toEqual(['A']);
  });

  it('throws on invalid syntax', () => {
    expect(() => extractDependencies('Line(A, ', known)).toThrow();
  });
});

describe('findUndefinedSymbols', () => {
  const known = ['A', 'B', 'f'];

  it('reports symbols that are neither known nor built-in', () => {
    expect(findUndefinedSymbols('Line(A, B)', known)).toEqual([]);
    expect(findUndefinedSymbols('Line(A, C)', known)).toEqual(['C']);
    expect(findUndefinedSymbols('sin(x) + pi', known)).toEqual(['x']);
  });

  it('respects exclusions', () => {
    expect(findUndefinedSymbols('x^2 + A.x', known, ['f', 'x'])).toEqual([]);
  });

  it('does not flag property names in dot notation', () => {
    expect(findUndefinedSymbols('A.x + B.y', known)).toEqual([]);
  });

  it('accepts geometric vocabulary and mathjs built-ins', () => {
    expect(findUndefinedSymbols('Midpoint(A, B) + sqrt(2) * pi', known)).toEqual([]);
  });
});

describe('evaluateExpression', () => {
  it('evaluates plain expressions', () => {
    expect(evaluateExpression('2 + 3 * 4')).toBe(14);
  });

  it('resolves scope values, including geometry functions', () => {
    const scope = {
      A: { kind: 'point', x: 0, y: 0 },
      B: { kind: 'point', x: 3, y: 4 },
    };
    expect(evaluateExpression('Distance(A, B)', scope)).toBe(5);
    expect(evaluateExpression('Midpoint(A, B)', scope)).toEqual({ kind: 'point', x: 1.5, y: 2 });
  });

  it('lets scope shadow built-in names', () => {
    expect(evaluateExpression('sin', { sin: 42 })).toBe(42);
  });

  it('returns consistent results across repeated cached evaluations', () => {
    const scope1 = { x: 2, A: { x: 1, y: 0 } };
    const scope2 = { x: 3, A: { x: 5, y: 0 } };
    expect(evaluateExpression('x^2 + A.x', scope1)).toBe(5);
    expect(evaluateExpression('x^2 + A.x', scope2)).toBe(14);
    expect(evaluateExpression('x^2 + A.x', scope1)).toBe(5);
  });
});