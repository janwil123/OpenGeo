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
import { labelRuns, labelTextToLatex } from './labelText.js';

describe('labelRuns', () => {
  const shown = (typed: string) =>
    labelRuns(typed)
      .map(({ text, script }) => (script ? `${script}(${text})` : text))
      .join('');

  it('reads Greek names, LaTeX and plain characters alike', () => {
    for (const typed of ['π/2', 'pi/2', '\\pi/2', '$\\pi/2$']) {
      expect(shown(typed)).toBe('π/2');
    }
    for (const typed of ['90°', '90^\\circ', '90^{\\circ}']) expect(shown(typed)).toBe('90°');
    expect(shown('90° - 2alpha')).toBe('90° − 2α');
    expect(shown('alphabet')).toBe('alphabet');
  });

  it('finds subscripts and superscripts', () => {
    expect(shown('β_12')).toBe('βsub(12)');
    expect(shown('β₁₂')).toBe('βsub(12)');
    expect(shown('x²+y^{a+b}')).toBe('xsup(2)+ysup(a+b)');
    expect(shown('x_')).toBe('x_');
  });
});

describe('fractions', () => {
  it('are stacked, with or without braces', () => {
    for (const typed of ['\\frac{\\pi}{3}', '\\frac{π}3', '\\frac\\pi3', '\\dfrac {pi} {3}']) {
      expect(labelRuns(typed)).toEqual([
        { text: 'π/3', fraction: { over: [{ text: 'π' }], under: [{ text: '3' }] } },
      ]);
      expect(labelTextToLatex(typed)).toBe('\\frac{\\pi}{3}');
    }
    expect(labelTextToLatex('2\\frac{α_{1}+β}{2}^2')).toBe('2\\frac{\\alpha_1+\\beta}{2}^2');
  });

  it('are written on one line inside a fraction or a script', () => {
    expect(labelTextToLatex('\\frac{\\frac{1}{2}}{3}')).toBe('\\frac{1/2}{3}');
    expect(labelTextToLatex('x^{\\frac12}')).toBe('x^{1/2}');
  });

  it('may be unfinished', () => {
    for (const typed of ['\\frac', '\\frac{π', '\\frac{π}{', '\\frac{}{}']) {
      expect(() => labelTextToLatex(typed)).not.toThrow();
    }
  });
});

describe('labelTextToLatex', () => {
  it('writes math', () => {
    const cases = {
      '2α': '2\\alpha',
      'β_1': '\\beta_1',
      '90° - α': '90^{\\circ}-\\alpha',
      "α'": '\\alpha^{\\prime}',
      ABC: 'ABC',
      '∠ABC': '\\angle ABC',
      '0,5': '0{,}5',
      'given angle': '\\mathrm{given}\\ \\mathrm{angle}',
    };
    for (const [typed, latex] of Object.entries(cases)) expect(labelTextToLatex(typed)).toBe(latex);
  });

  it('never repeats a script on one base, and escapes what is special', () => {
    expect(labelTextToLatex('α_1_2')).toBe('\\alpha_1 {}_2');
    expect(labelTextToLatex('x²°')).toBe('x^2 {}^{\\circ}');
    expect(labelTextToLatex('_1')).toBe('{}_1');
    expect(labelTextToLatex('5%&#_\\{}')).toBe('5\\%\\&\\#\\_');
    expect(labelTextToLatex('nõu')).toBe('\\mbox{nõu}');
    expect(labelTextToLatex('  α  ')).toBe('\\alpha');
    expect(labelTextToLatex('5 _1')).toBe('5\\ {}_1');
  });
});
