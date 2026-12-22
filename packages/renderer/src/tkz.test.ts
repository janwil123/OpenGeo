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
    it('exports indexed line∩circle points with tkzInterLC', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
        k.define('A = Point(-5, 0)');
        k.define('B = Point(5, 0)');
        k.define('L = Line(A, B)');
        k.define('F = Intersection(L, c)[1]');
        k.define('G = Intersection(L, c)[2]');
      });
      expect(tex).toContain('\\tkzInterLC(A,B)(O,P) \\tkzGetFirstPoint{F}');
      expect(tex).toContain('\\tkzInterLC(A,B)(O,P) \\tkzGetSecondPoint{G}');
      expect(tex).toContain('\\tkzDrawPoints(O,P,A,B,F,G)');
    });

    it('exports the points of a bare Intersection definition individually', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
        k.define('A = Point(-5, 0)');
        k.define('B = Point(5, 0)');
        k.define('L = Line(A, B)');
        k.define('I = Intersection(L, c)'); // explodes into I + an auto-labelled point
      });
      expect(tex).toContain('\\tkzInterLC(A,B)(O,P) \\tkzGetFirstPoint{I}');
      expect(tex).toMatch(/\\tkzInterLC\(A,B\)\(O,P\) \\tkzGetSecondPoint\{[A-Z]\}/);
    });

    it('exports circle∩circle intersections with tkzInterCC', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('P = Point(2, 0)');
        k.define('Q = Point(3, 0)');
        k.define('c1 = Circle(A, Q)'); // r = 3
        k.define('c2 = Circle(B, P)'); // r = 2; d = 4 → two intersections
        k.define('F = Intersection(c1, c2)[1]');
        k.define('G = Intersection(c1, c2)[2]');
      });
      expect(tex).toContain('\\tkzInterCC(A,Q)(B,P) \\tkzGetFirstPoint{F}');
      expect(tex).toContain('\\tkzInterCC(A,Q)(B,P) \\tkzGetSecondPoint{G}');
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
        k.define('I = Intersection(L, c)[1]'); // line∩circle, but c uses a radius
        k.define('J = Intersection(L, c)[2]');
      });
      expect(tex).toContain('\\tkzDefMidPoint(M,B) \\tkzGetPoint{N}');
      // I/J: the circle is defined by a radius, so InterLC's point form
      // does not apply — fallback to the computed points, ordered by
      // angle on the circle: (2, 0) (angle 0°) before (−2, 0) (180°).
      expect(tex).toContain('% I = Intersection(L, c)[1]');
      expect(tex).toContain('\\tkzDefPoint(2, 0){I}');
      expect(tex).toContain('\\tkzDefPoint(-2, 0){J}');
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
describe('toTkzEuclid — nonexistent objects', () => {
  // A line at y = 9 misses the circle of radius 3: its intersection points
  // are recorded as nonexistent and cannot be exported to tkz-euclide.
  function setupMissing(kernel: Kernel): void {
    kernel.define('O = Point(0, 0)');
    kernel.define('R = Point(3, 0)');
    kernel.define('c = Circle(O, R)');
    kernel.define('A = Point(-5, 9)');
    kernel.define('B = Point(5, 9)');
    kernel.define('L = Line(A, B)');
  }

  it('comments on a point whose intersection does not exist', () => {
    const tex = exportTkz((k) => {
      setupMissing(k);
      k.define('F = Intersection(L, c)[1]');
    });
    expect(tex).toContain('F = Intersection(L, c)[1] — does not exist');
    // The point is not defined or drawn anywhere in the picture.
    expect(tex).not.toContain('{F}');
    // The rest of the construction still exports.
    expect(tex).toContain('\\tkzDrawCircle(O,R)');
  });

  it('comments on objects that depend on a nonexistent point', () => {
    const tex = exportTkz((k) => {
      setupMissing(k);
      k.define('F = Intersection(L, c)[1]');
      k.define('M = Midpoint(F, B)');
    });
    expect(tex).toContain('does not exist');
    expect(tex).not.toContain('{M}');
  });

  it('exports the point again once the geometry intersects', () => {
    const tex = exportTkz((k) => {
      setupMissing(k);
      k.define('F = Intersection(L, c)[1]');
      // Move the line down into the circle: the intersection exists now.
      k.movePoint('A', -5, 0);
      k.movePoint('B', 5, 0);
    });
    expect(tex).not.toContain('does not exist');
    expect(tex).toContain('\\tkzInterLC');
    expect(tex).toContain('{F}');
  });
});
