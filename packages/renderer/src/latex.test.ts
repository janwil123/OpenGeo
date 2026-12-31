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
import { expressionToLatex, labelToLatex } from './latex.js';

describe('expressionToLatex', () => {
  it('renders division as a real fraction, with pipe notation', () => {
    expect(expressionToLatex('Distance(A, B) / Distance(B, C)')).toBe('\\frac{|AB|}{|BC|}');
    // Pipe notation desugars and comes back as itself.
    expect(expressionToLatex('|AB| / |BC|')).toBe('\\frac{|AB|}{|BC|}');
    expect(expressionToLatex('|s|')).toBe('|s|');
  });

  it('renders sqrt, powers, unary minus and parentheses', () => {
    expect(expressionToLatex('sqrt(2)')).toBe('\\sqrt{2}');
    expect(expressionToLatex('x ^ 2')).toBe('x^{2}');
    expect(expressionToLatex('-Distance(A, B)')).toBe('-|AB|');
    expect(expressionToLatex('(Distance(A, B) + 1) / 2')).toBe(
      '\\frac{\\left(|AB| + 1\\right)}{2}',
    );
  });

  it('renders multiplication with \\cdot and trims constant noise', () => {
    expect(expressionToLatex('2 * |AB|')).toBe('2 \\cdot |AB|');
    expect(expressionToLatex('0.30000000000000004 + 1')).toBe('0.3 + 1');
  });

  it('renders angles, trig and pi', () => {
    expect(expressionToLatex('Angle(A, B, C)')).toBe('\\angle\\left(A, B, C\\right)');
    expect(expressionToLatex('sin(x)')).toBe('\\sin\\left(x\\right)');
    expect(expressionToLatex('pi')).toBe('\\pi');
  });

  it('keeps Greek labels and escapes underscores', () => {
    expect(expressionToLatex('α + 1')).toBe('α + 1');
    expect(expressionToLatex('A_1 + 1')).toBe('A\\_1 + 1');
  });

  it('renders symbol-argument Distances with pipes (no type information)', () => {
    // The renderer cannot tell a point-line distance from two points —
    // any 1–2 symbol Distance renders in pipe notation.
    expect(expressionToLatex('Distance(A, L)')).toBe('|AL|');
  });

  it('falls back to a LaTeX call form for unknown functions', () => {
    expect(expressionToLatex('foo(1)')).toBe('\\mathrm{foo}\\left(1\\right)');
  });
});
describe('labelToLatex', () => {
  it('writes Greek letters as commands and subscripts in braces', () => {
    const cases = { A: 'A', α: '\\alpha', A_1: 'A_1', α_12: '\\alpha_{12}', βx: '\\beta x', a_b_c: 'a_{b\\_c}', _a: '\\_a', a_: 'a\\_', ο: 'o' };
    for (const [label, latex] of Object.entries(cases)) expect(labelToLatex(label)).toBe(latex);
  });
});
