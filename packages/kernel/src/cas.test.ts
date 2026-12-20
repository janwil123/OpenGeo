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
import { evaluateExpression } from './parser.js';
import { findRefs, runCasCommand, substituteRefs } from './cas.js';

describe('findRefs', () => {
  it('finds bare labels and dotted references', () => {
    expect(findRefs('x^2 + A.x + r')).toEqual([
      { label: 'x', prop: null },
      { label: 'A', prop: 'x' },
      { label: 'r', prop: null },
    ]);
  });

  it('deduplicates, in order of appearance', () => {
    expect(findRefs('A.x + A.x + A.y')).toEqual([
      { label: 'A', prop: 'x' },
      { label: 'A', prop: 'y' },
    ]);
  });

  it('also reports function-call symbols (the caller filters)', () => {
    expect(findRefs('sin(A)')).toEqual([
      { label: 'sin', prop: null },
      { label: 'A', prop: null },
    ]);
  });

  it('does not confuse decimals with references', () => {
    // References must start with a letter/underscore, so `2.5` yields nothing.
    expect(findRefs('2.5 * x')).toEqual([{ label: 'x', prop: null }]);
  });

  it('finds Greek-letter labels (angle measurements)', () => {
    expect(findRefs('x^2 + α.x + β')).toEqual([
      { label: 'x', prop: null },
      { label: 'α', prop: 'x' },
      { label: 'β', prop: null },
    ]);
    // A Greek label adjacent to another label is part of that longer label.
    expect(findRefs('αβ')).toEqual([{ label: 'αβ', prop: null }]);
  });
});

describe('substituteRefs', () => {
  it('replaces only the listed references', () => {
    const symbols = new Map([
      ['A.x', 'zzq1'],
      ['r', 'zzq2'],
    ]);
    expect(substituteRefs('A.x * x + r + B.y', symbols)).toBe('zzq1 * x + zzq2 + B.y');
  });

  it('leaves the expression untouched when nothing matches', () => {
    expect(substituteRefs('x^2 + 1', new Map())).toBe('x^2 + 1');
  });
});

describe('runCasCommand', () => {
  it('differentiates', () => {
    expect(runCasCommand('Derivative', 'x^3 - 2*x + 5', 'x')).toBe('3*x^2-2');
  });

  it('integrates without a constant of integration', () => {
    expect(runCasCommand('Integral', '3*x^2 + 1', 'x')).toBe('x^3+x');
  });

  it('simplifies', () => {
    expect(runCasCommand('Simplify', '(x^2 + x)/x', 'x')).toBe('x+1');
  });

  it('expands and factors', () => {
    expect(runCasCommand('Expand', '(x+1)^3', 'x')).toBe('x^3+3*x^2+3*x+1');
    expect(runCasCommand('Factor', 'x^2 - 1', 'x')).toBe('(x-1)*(x+1)');
  });

  it('treats placeholders as constants (verified numerically)', () => {
    // d/dx (c·x²) = 2c·x → at x = 3, c = 2 → 12
    const result = runCasCommand('Derivative', 'zzq7 * x^2', 'x');
    expect(evaluateExpression(result, { zzq7: 2, x: 3 })).toBe(12);
  });

  it('produces mathjs-compatible output for common functions', () => {
    // sqrt derivative → 1/(2·x^(1/2)); at x = 4 → 0.25
    const result = runCasCommand('Derivative', 'sqrt(x)', 'x');
    expect(evaluateExpression(result, { x: 4 })).toBeCloseTo(0.25);
    // 1/x integral → log(x); at x = 1 → 0
    const logResult = runCasCommand('Integral', '1/x', 'x');
    expect(evaluateExpression(logResult, { x: 1 })).toBe(0);
  });
});