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
import { Kernel } from 'kernel';
import type { GeoObject } from 'kernel';
import { toTkzEuclid } from './tkz.js';

function exportTkz(setup: (kernel: Kernel) => void, options = {}): string {
  const kernel = new Kernel();
  setup(kernel);
  const objects: GeoObject[] = kernel.listObjects();
  return toTkzEuclid(objects, options);
}

describe('toTkzEuclid', () => {
  describe('points', () => {
    it('exports free points as tkzDefPoint with current coordinates', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(1, 2)');
        k.movePoint('A', 3.5, -2);
      });
      expect(tex).toContain('\\tkzDefPoint(3.5, -2){A}');
      expect(tex).toContain('\\tkzDrawPoints(A)');
      expect(tex).toContain('\\tkzLabelPoints(A)');
    });

    it('exports midpoints natively', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 6)');
        k.define('M = Midpoint(A, B)');
      });
      expect(tex).toContain('\\tkzDefMidPoint(A,B) \\tkzGetPoint{M}');
      expect(tex).toContain('\\tkzDrawPoints(A,B,M)');
    });

    it('exports the midpoint of a labeled segment natively', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('s = Segment(A, B)');
        k.define('M = Midpoint(s)');
      });
      expect(tex).toContain('\\tkzDefMidPoint(A,B) \\tkzGetPoint{M}');
    });

    it('exports line∩line intersections natively', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('C = Point(2, -2)');
        k.define('D = Point(2, 2)');
        k.define('L1 = Line(A, B)');
        k.define('L2 = Line(C, D)');
        k.define('I = Intersection(L1, L2)');
      });
      expect(tex).toContain('\\tkzInterLL(A,B)(C,D) \\tkzGetPoint{I}');
    });
  });

  describe('lines, segments, circles', () => {
    it('draws Line(A, B) through the two points', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(3, 4)');
        k.define('L = Line(A, B)');
      });
      expect(tex).toContain('\\tkzDrawLine(A,B)');
    });

    it('draws segments between their endpoint labels', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(3, 4)');
        k.define('s = Segment(A, B)');
      });
      expect(tex).toContain('\\tkzDrawSegment(A,B)');
    });

    it('draws circles through a point natively', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
      });
      expect(tex).toContain('\\tkzDrawCircle(O,P)');
    });

    it('draws radius circles via tkzDefCircle[R] + a helper point', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('c = Circle(O, 2.5)');
      });
      expect(tex).toContain('\\tkzDefCircle[R](O,2.5) \\tkzGetPoint{aux1}');
      expect(tex).toContain('\\tkzDrawCircle(O,aux1)');
      // The helper point is scaffolding: not drawn, not labeled.
      expect(tex).not.toContain('\\tkzDrawPoints(O,aux1)');
    });

    it('exports Parallel natively through the reference line', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('P = Point(1, 2)');
        k.define('L = Line(A, B)');
        k.define('M = Parallel(L, P)');
      });
      expect(tex).toContain('\\tkzDefLine[parallel=through P](A,B) \\tkzGetPoint{aux1}');
      expect(tex).toContain('\\tkzDrawLine(P,aux1)');
    });

    it('exports Perpendicular natively (also in point-first argument order)', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('P = Point(2, 1)');
        k.define('L = Line(A, B)');
        k.define('M = Perpendicular(P, L)');
      });
      expect(tex).toContain('\\tkzDefLine[perpendicular=through P](A,B) \\tkzGetPoint{aux1}');
      expect(tex).toContain('\\tkzDrawLine(P,aux1)');
    });
  });

  describe('intersections yielding point lists', () => {
    it('exports line∩circle with tkzInterLC, defining both points', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
        k.define('A = Point(-5, 0)');
        k.define('B = Point(5, 0)');
        k.define('L = Line(A, B)');
        k.define('I = Intersection(L, c)');
      });
      expect(tex).toContain(
        '\\tkzInterLC(A,B)(O,P) \\tkzGetFirstPoint{I} \\tkzGetSecondPoint{I2}',
      );
      expect(tex).toContain('\\tkzDrawPoints(O,P,A,B,I,I2)');
    });

    it('exports circle∩circle with tkzInterCC, defining both points', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('P = Point(2, 0)');
        k.define('Q = Point(3, 0)');
        k.define('c1 = Circle(A, Q)'); // r = 3
        k.define('c2 = Circle(B, P)'); // r = 2; d = 4 → two intersections
        k.define('I = Intersection(c1, c2)');
      });
      expect(tex).toContain(
        '\\tkzInterCC(A,Q)(B,P) \\tkzGetFirstPoint{I} \\tkzGetSecondPoint{I2}',
      );
    });

    it('avoids a label clash for the second point', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
        k.define('A = Point(-5, 0)');
        k.define('B = Point(5, 0)');
        k.define('L = Line(A, B)');
        k.define('I = Intersection(L, c)');
        k.define('I2 = Point(9, 9)'); // taken → the second point becomes I3
      });
      expect(tex).toContain('\\tkzGetSecondPoint{I3}');
    });

    it('comments on empty intersection results', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('L = Line(A, B)');
        k.define('O = Point(0, 3)');
        k.define('P = Point(0, 4)');
        k.define('c = Circle(O, P)');
        k.define('I = Intersection(L, c)'); // parallel: no intersection
      });
      expect(tex).toContain('% I = Intersection(L, c) — no intersection points');
      expect(tex).not.toContain('\\tkzGetFirstPoint{I}');
    });
  });

  describe('fallbacks', () => {
    it('computes coordinates for bare expressions', () => {
      const tex = exportTkz((k) => {
        k.define('L = Line(Point(0, 0), Point(3, 4))'); // no point dependencies
      });
      // Line through (0,0) and (3,4): 4x - 3y = 0 (normal (-4, 3)).
      // Fallback defines two helper points on it, then draws through them.
      expect(tex).toContain('% L = Line(Point(0, 0), Point(3, 4))');
      expect(tex).toMatch(/\\tkzDefPoint\(0, 0\)\{aux1\}/);
      expect(tex).toMatch(/\\tkzDefPoint\(0\.75, 1\)\{aux2\}/);
      expect(tex).toContain('\\tkzDrawLine(aux1,aux2)');
    });

    it('falls back for dependent points it cannot map natively', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(2, 0)');
        k.define('M = Midpoint(A, B)');
        k.define('N = Midpoint(M, B)'); // Midpoint(M, B) — M is a point, still native
        k.define('c = Circle(A, 2)');
        k.define('L = Line(A, B)');
        k.define('I = Intersection(L, c)'); // line∩circle, but c uses a radius
      });
      expect(tex).toContain('\\tkzDefMidPoint(M,B) \\tkzGetPoint{N}');
      // I: the circle is defined by a radius, so InterLC's point form
      // does not apply — fallback to the computed points, ordered by
      // angle on the circle: (2, 0) (angle 0°) before (−2, 0) (180°).
      expect(tex).toContain('% I = Intersection(L, c)');
      expect(tex).toContain('\\tkzDefPoint(2, 0){I}');
      expect(tex).toContain('\\tkzDefPoint(-2, 0){I2}');
    });

    it('avoids aux labels that collide with kernel labels', () => {
      const tex = exportTkz((k) => {
        k.define('aux1 = 5'); // a kernel object squatting on the first aux name
        k.define('A = Point(0, 0)');
        k.define('B = Point(3, 0)');
        k.define('L = Line(Point(0, 0), Point(0, 4))'); // vertical → fallback needs aux points
      });
      expect(tex).toContain('\\tkzDefPoint(0, 0){aux2}');
      expect(tex).toContain('\\tkzDefPoint(0, 1){aux3}');
      expect(tex).not.toMatch(/\{aux1\}/);
    });

    it('falls back to coordinates for the midpoint of an anonymous segment', () => {
      const tex = exportTkz((k) => {
        k.define('s = Segment(Point(0, 0), Point(4, 0))');
        k.define('M = Midpoint(s)');
      });
      expect(tex).toContain('\\tkzDefPoint(2, 0){M}');
    });

    it('draws three-point circles via the computed center', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(2, 0)');
        k.define('C = Point(0, 2)');
        k.define('Circle(A, B, C)');
      });
      // No native tkz form: comment + auxiliary center, then radius circle.
      expect(tex).toContain('% Circle(A, B, C)');
      expect(tex).toContain('\\tkzDefCircle[R]');
      expect(tex).toContain('\\tkzDrawCircle');
    });
  });

  describe('skipped objects', () => {
    it('comments on functions and numbers without drawing them', () => {
      const tex = exportTkz((k) => {
        k.define('f(x) = x^2');
        k.define('r = 2.5');
      });
      expect(tex).toContain('% f(x) = x^2 — functions are not part of tkz-euclide');
      expect(tex).toContain('% r = 2.5 — numbers are inlined');
      expect(tex).not.toContain('\\tkzDrawPoints');
    });

    it('drops comments when comments: false', () => {
      const tex = exportTkz(
        (k) => {
          k.define('f(x) = x^2');
        },
        { comments: false },
      );
      expect(tex).not.toContain('% f(x)');
    });
  });

  describe('document wrapper', () => {
    it('wraps in a standalone document by default', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
      });
      expect(tex).toContain('\\documentclass[border=10pt]{standalone}');
      expect(tex).toContain('\\usepackage{tkz-euclide}');
      expect(tex).toContain('\\begin{tikzpicture}');
      expect(tex).toContain('\\end{document}');
    });

    it('returns only the picture body with document: false', () => {
      const tex = exportTkz(
        (k) => {
          k.define('A = Point(0, 0)');
        },
        { document: false },
      );
      expect(tex).not.toContain('\\documentclass');
      expect(tex).toContain('\\tkzDefPoint(0, 0){A}');
    });
  });

  it('handles an empty construction', () => {
    expect(exportTkz(() => {})).toContain('\\begin{tikzpicture}');
  });
});