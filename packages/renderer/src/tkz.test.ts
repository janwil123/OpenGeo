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
import type { AngleStyle, GeoObject } from 'kernel';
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

    it('exports perpendicular projections natively', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('L = Line(A, B)');
        k.define('P = Point(1, 2)');
        k.define('F = Projection(P, L)');
      });
      // tkz-euclide's direct projection transformation: the option
      // projects P onto the line through the base's two points.
      expect(tex).toContain('\\tkzDefPointBy[projection=onto A--B](P) \\tkzGetPoint{F}');
      expect(tex).not.toContain('% F = Projection(P, L)');
    });

    it('exports a projection onto a segment through its endpoints', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('s = Segment(A, B)');
        k.define('P = Point(1, 2)');
        k.define('F = Projection(P, s)');
      });
      // The segment resolves through its endpoints — the projection is
      // onto the segment's supporting line.
      expect(tex).toContain('\\tkzDefPointBy[projection=onto A--B](P) \\tkzGetPoint{F}');
    });

    it('exports incenter and circumcenter natively', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('C = Point(0, 3)');
        k.define('I = Incenter(A, B, C)');
        k.define('O = Circumcenter(A, B, C)');
      });
      expect(tex).toContain('\\tkzDefTriangleCenter[in](A,B,C) \\tkzGetPoint{I}');
      expect(tex).toContain('\\tkzDefTriangleCenter[circum](A,B,C) \\tkzGetPoint{O}');
      expect(tex).toContain('\\tkzDrawPoints(A,B,C,I,O)');
      expect(tex).not.toContain('% I = Incenter');
      expect(tex).not.toContain('% O = Circumcenter');
    });

    it('exports angle bisectors natively via the incenter', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(1, 0)');
        k.define('B = Point(0, 0)');
        k.define('C = Point(0, 1)');
        k.define('L = Bisector(A, B, C)');
      });
      // The internal bisector of ∠ABC is the line through the vertex B and
      // the incenter of triangle ABC.
      expect(tex).toContain('\\tkzDefTriangleCenter[in](A,B,C) \\tkzGetPoint{aux1}');
      expect(tex).toContain('\\tkzDrawLine(B,aux1)');
      expect(tex).not.toContain('% L = Bisector(A, B, C)');
    });

    it('exports rotations natively with tkzDefPointBy', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(1, 0)');
        k.define('O = Point(0, 0)');
        k.define('Q = Rotate(A, O, 90)');
      });
      expect(tex).toContain('\\tkzDefPointBy[rotation= center O angle 90](A) \\tkzGetPoint{Q}');
      expect(tex).toContain('\\tkzDrawPoints(A,O,Q)');
      expect(tex).not.toContain('% Q = Rotate(A, O, 90)');
    });

    it('exports negative and fractional rotation angles', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(1, 0)');
        k.define('O = Point(0, 0)');
        k.define('Q = Rotate(A, O, -30)');
        k.define('R = Rotate(A, O, 22.5)');
      });
      expect(tex).toContain('\\tkzDefPointBy[rotation= center O angle -30](A) \\tkzGetPoint{Q}');
      expect(tex).toContain('\\tkzDefPointBy[rotation= center O angle 22.5](A) \\tkzGetPoint{R}');
    });

    it('makes a slider a macro that the rotation uses', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(1, 0)');
        k.define('O = Point(0, 0)');
        k.define('α = Slider(45, 0, 180, 1)');
        k.define('Q = Rotate(A, O, α)');
      });
      expect(tex).toContain('\\def\\slideralpha{45} % slider α, 0 to 180\n');
      expect(tex).toContain('\\tkzDefPointBy[rotation= center O angle \\slideralpha](A) \\tkzGetPoint{Q}');
      expect(tex).not.toContain('% Q = Rotate(A, O, α)');
    });

    it('computes expressions of sliders in TeX', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(1, 0)');
        k.define('O = Point(0, 0)');
        k.define('α = Slider(45, 0, 180, 1)');
        k.define('β = Slider(30, 0, 180, 1)');
        k.define('Q = Rotate(A, O, α * β)'); // 45 * 30 = 1350° — an expression
      });
      expect(tex).toContain('angle \\fpeval{\\slideralpha*\\sliderbeta}](A)');
    });

    it('falls back for rotation angles it cannot compute', () => {
      const tex = exportTkz((k) => {
        for (const d of ['A = Point(1, 0)', 'O = Point(0, 0)', 'Q = Rotate(A, O, 90 * |OA|)']) k.define(d);
      });
      expect(tex).toMatch(/\\tkzDefPoint\([^)]*\)\{Q\}/);
      expect(tex).not.toContain('\\tkzDefPointBy');
    });

    it('uses sliders in radii, coordinates and numbers computed from them', () => {
      const tex = exportTkz((k) => {
        for (const d of [
          'O = Point(0, 0)',
          'k = Slider(2, 0, 5, 1)',
          'k1 = Slider(1, 0, 5, 1)',
          'λ = Slider(3, 0, 5, 1)',
          'lambda = Slider(3, 0, 5, 1)',
          'unused = Slider(1, 0, 5, 1)',
          'm = 2k + 1',
          'c = Circle(O, k)',
          'P = Point(k1, 1/2 m)',
          'Q = Point(λ - lambda, sqrt(k))',
          'R = Point(1 + 1, 3)',
          'S = Point(λ^2, 0)',
        ]) k.define(d);
      });
      expect(tex).toContain('\\tkzDefShiftPoint[O](\\sliderk,0){');
      expect(tex).toContain('\\tkzDefPoint(\\sliderkone, \\fpeval{(1/2*((2*\\sliderk)+1))}){P}');
      expect(tex).toContain('\\tkzDefPoint(\\fpeval{\\sliderlambda-\\sliderlambdax}, \\fpeval{sqrt(\\sliderk)}){Q}');
      expect(tex).toContain('\\tkzDefPoint(2, 3){R}');
      // The macro's text may be negative.
      expect(tex).toContain('\\fpeval{(\\sliderlambda)^2}');
      expect(tex).not.toContain('unused');
    });

    it('exports homotheties natively, whatever the ratio is', () => {
      const tex = exportTkz((k) => {
        for (const d of [
          'A = Point(1, 2)',
          'O = Point(0, 0)',
          'k = Slider(3, 0, 5, 1)',
          'P = Homothety(A, O, -1.5)',
          'Q = Homothety(A, O, k)',
          'R = Homothety(A, O, |OP| / (k * |OA|))',
          'S = Homothety(O, O, 2)',
        ]) k.define(d);
      });
      expect(tex).toContain('\\tkzDefPointBy[homothety= center O ratio -1.5](A) \\tkzGetPoint{P}');
      expect(tex).toContain('\\tkzDefPointBy[homothety= center O ratio \\sliderk](A) \\tkzGetPoint{Q}');
      expect(tex).toContain('\\tkzDefPointBy[homothety= center O ratio 0.5](A) \\tkzGetPoint{R}');
      expect(tex).toContain('\\tkzDefPointBy[homothety= center O ratio 2](O) \\tkzGetPoint{S}');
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

  describe('label placement', () => {
    // A viewport scale of 28.3465 px/unit (one TikZ unit = one cm) makes
    // the px→pt conversion factor exactly 1, so the expected pt offsets
    // equal the drag (y flipped: screen y down = figure y up).
    const SCALE_1_TO_1 = { viewportScale: 28.3465 };

    it('keeps untouched labels in the bulk default placement', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
      });
      expect(tex).toContain('\\tkzLabelPoints(A,B)');
      expect(tex).not.toContain('\\node[label style');
    });

    it('places a dragged label at its drag offset from the point, in pt', () => {
      // The offset is the user's drag (not the total on-canvas position),
      // flipped into figure orientation (y up) and converted
      // world-faithfully at the viewport scale. The anchor stays `label
      // style`'s default (below), so the placement is linear in the
      // drag — no snapping between directions, no jump.
      const cases: [number, number, number, number][] = [
        // [drag dx, drag dy, offset x pt, offset y pt]
        [-20, -20, -20, 20], // dragged up-left on the canvas
        [0, 30, 0, -30], // straight down — screen y down = figure below
        [0, -30, 0, 30], // straight up
        [30, 0, 30, 0], // right
        [-30, 0, -30, 0], // left
        [-30, -20, -30, 20],
        [20, 20, 20, -20],
        [20, -20, 20, 20],
        [0, 0, 0, 0], // degenerate: no drag — the label sits on the point
      ];
      for (const [dx, dy, x, y] of cases) {
        const tex = exportTkz((k) => {
          k.define('A = Point(0, 0)');
          k.setLabelOffset('A', { dx, dy });
        }, SCALE_1_TO_1);
        const position = x === 0 && y === 0 ? '(A)' : `($(A)+(${x}pt,${y}pt)$)`;
        expect(tex).toContain(`\\node[label style] at ${position} {$A$};`);
        expect(tex).not.toContain('\\tkzLabelPoints');
      }
    });

    it('converts at the default viewport scale when none is given', () => {
      // Default scale 50 px/unit → factor 28.3465/50 ≈ 0.56693 pt/px.
      // A drag of (-20, -20) gives (-20 × 0.56693, 20 × 0.56693) ≈
      // (-11.34, 11.34) pt.
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.setLabelOffset('A', { dx: -20, dy: -20 });
      });
      expect(tex).toContain('\\node[label style] at ($(A)+(-11.34pt,11.34pt)$) {$A$};');
    });

    it('splits touched and untouched labels', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.setLabelOffset('B', { dx: -20, dy: -20 });
      }, SCALE_1_TO_1);
      expect(tex).toContain('\\tkzDrawPoints(A,B)');
      expect(tex).toContain('\\tkzLabelPoints(A)');
      expect(tex).toContain('\\node[label style] at ($(B)+(-20pt,20pt)$) {$B$};');
    });

    it('places both labels of a shifted point list', () => {
      // A point list carries one offset for all its labels (the canvas
      // draws every indexed label with it) — both exported labels get
      // the same placement.
      const list: GeoObject = {
        id: 'list1',
        label: 'I',
        kind: 'points',
        definition: 'Intersection(L, c)',
        rhs: 'Intersection(L, c)',
        deps: ['L', 'c'],
        value: [
          { kind: 'point', x: -1, y: 0 },
          { kind: 'point', x: 1, y: 0 },
        ],
        labelOffset: { dx: -20, dy: -20 },
      };
      const tex = toTkzEuclid([list], SCALE_1_TO_1);
      expect(tex).toContain('\\node[label style] at ($(I)+(-20pt,20pt)$) {$I$};');
      expect(tex).toContain('\\node[label style] at ($(I2)+(-20pt,20pt)$) {$I2$};');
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
      expect(tex).toContain('\\tkzDrawSegments(A,B)');
    });

    it('consolidates segments into a single tkzDrawSegments command', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('C = Point(4, 3)');
        k.define('s1 = Segment(A, B)');
        k.define('s2 = Segment(B, C)');
      });
      // One command for all segments, in kernel order — space-separated
      // pairs inside one parenthesised argument.
      expect(tex).toContain('\\tkzDrawSegments(A,B B,C)');
      expect(tex).not.toContain('\\tkzDrawSegment(');
    });

    it('includes fallback segments in the consolidated command', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('s1 = Segment(A, B)');
        k.define('s2 = Segment(Point(0, 1), Point(1, 2))'); // anonymous → fallback
      });
      // The fallback segment's helper points join the same command —
      // their declarations precede it (declarations before drawings).
      expect(tex).toMatch(/\\tkzDrawSegments\(A,B aux1,aux2\)/);
    });

    it('draws circles through a point natively', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
      });
      expect(tex).toContain('\\tkzDrawCircle(O,P)');
    });

    it('defines the circumcenter with tkzDefTriangleCenter for three-point circles', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(2, 0)');
        k.define('C = Point(0, 2)');
        k.define('Circle(A, B, C)');
      });
      // Native construction: circumcenter as a helper point, then the
      // circle drawn through the first point around it.
      expect(tex).toContain('\\tkzDefTriangleCenter[circum](A,B,C) \\tkzGetPoint{aux1}');
      expect(tex).toContain('\\tkzDrawCircle(aux1,A)');
      expect(tex).not.toContain('% Circle(A, B, C)');
      // The circumcenter is scaffolding: not drawn, not labeled.
      expect(tex).toContain('\\tkzDrawPoints(A,B,C)');
      expect(tex).not.toMatch(/\\tkzDrawPoints\([^)]*aux/);
    });

    it('draws radius circles via a helper point at that distance', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('c = Circle(O, 2.5)');
      });
      expect(tex).toContain('\\tkzDefShiftPoint[O](2.5,0){aux1}');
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

    it('exports a perpendicular to a segment natively through its endpoints', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('s = Segment(A, B)');
        k.define('P = Point(2, 2)');
        k.define('M = Perpendicular(s, P)');
      });
      // The segment's endpoints are the base of the native construction —
      // not a coordinate dump of the perpendicular's direction.
      expect(tex).toContain('\\tkzDefLine[perpendicular=through P](A,B) \\tkzGetPoint{aux1}');
      expect(tex).toContain('\\tkzDrawLine(P,aux1)');
      expect(tex).not.toContain('% M = Perpendicular(s, P)');
    });

    it('exports a perpendicular to a derived line natively through its points', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('P = Point(2, 2)');
        k.define('Q = Point(-2, 3)');
        k.define('L = Line(A, B)');
        k.define('L2 = Parallel(L, Q)');
        k.define('M = Perpendicular(L2, P)');
      });
      // L2 is drawn through Q and aux1 — those labels are the base of the
      // perpendicular construction.
      expect(tex).toContain('\\tkzDefLine[perpendicular=through P](Q,aux1) \\tkzGetPoint{aux2}');
      expect(tex).toContain('\\tkzDrawLine(P,aux2)');
      expect(tex).not.toContain('% M = Perpendicular(L2, P)');
    });

    it('exports a parallel to a segment natively through its endpoints', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('s = Segment(A, B)');
        k.define('P = Point(1, 2)');
        k.define('M = Parallel(s, P)');
      });
      expect(tex).toContain('\\tkzDefLine[parallel=through P](A,B) \\tkzGetPoint{aux1}');
      expect(tex).toContain('\\tkzDrawLine(P,aux1)');
    });

    it('exports an intersection with a derived line natively', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('C = Point(0, 2)');
        k.define('D = Point(4, 4)');
        k.define('L1 = Line(A, B)');
        k.define('L2 = Parallel(L1, C)'); // horizontal through C
        k.define('L3 = Line(C, D)');
        k.define('I = Intersection(L2, L3)');
      });
      // L2 is drawn through C and aux1 — those are the base of InterLL.
      expect(tex).toContain('\\tkzInterLL(C,aux1)(C,D) \\tkzGetPoint{I}');
      expect(tex).not.toContain('% I = Intersection(L2, L3)');
    });

    it('exports an intersection with a segment natively through its endpoints', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('s = Segment(A, B)');
        k.define('C = Point(1, -2)');
        k.define('D = Point(1, 3)');
        k.define('L = Line(C, D)');
        k.define('I = Intersection(s, L)');
      });
      // The kernel computes the point on the supporting line — InterLL
      // through the segment endpoints draws exactly that line.
      expect(tex).toContain('\\tkzInterLL(A,B)(C,D) \\tkzGetPoint{I}');
    });

    it('exports a line∩circle intersection on a derived line natively', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('R = Point(3, 0)');
        k.define('c = Circle(O, R)');
        k.define('A = Point(-5, 0)');
        k.define('B = Point(5, 0)');
        k.define('Q = Point(0, 2)');
        k.define('L = Line(A, B)');
        k.define('L2 = Parallel(L, Q)'); // y = 2, cuts the circle twice
        k.define('I = Intersection(L2, c)');
      });
      expect(tex).toContain('\\tkzInterLC(Q,aux1)(O,R) \\tkzGetSecondPoint{I}');
    });
  });

  describe('intersections yielding point lists', () => {
    it('exports indexed line∩circle points with tkzInterLC', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
        k.define('A = Point(-5, 1)');
        k.define('B = Point(5, 1)');
        k.define('L = Line(A, B)');
        k.define('F = Intersection(L, c)[1]');
        k.define('G = Intersection(L, c)[2]');
      });
      expect(tex).toContain('\\tkzInterLC(A,B)(O,P) \\tkzGetSecondPoint{F}');
      expect(tex).toContain('\\tkzInterLC(A,B)(O,P) \\tkzGetFirstPoint{G}');
      expect(tex).toContain('\\tkzDrawPoints(O,P,A,B,F,G)');
    });

    it('exports the points of a bare Intersection definition individually', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
        k.define('A = Point(-5, 1)');
        k.define('B = Point(5, 1)');
        k.define('L = Line(A, B)');
        k.define('I = Intersection(L, c)'); // explodes into I + an auto-labelled point
      });
      expect(tex).toContain('\\tkzInterLC(A,B)(O,P) \\tkzGetSecondPoint{I}');
      expect(tex).toMatch(/\\tkzInterLC\(A,B\)\(O,P\) \\tkzGetFirstPoint\{[A-Z]\}/);
    });

    it('computes the points of a line through the centre, which tkz cannot tell apart', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(0, 0)');
        k.define('P = Point(3, 0)');
        k.define('c = Circle(O, P)');
        k.define('A = Point(-5, 0)');
        k.define('L = Line(A, O)');
        k.define('F = Intersection(L, c)[1]');
        k.define('G = Intersection(L, c)[2]');
      });
      expect(tex).not.toContain('\\tkzInterLC');
      expect(tex).toContain('\\tkzDefPoint(-3, 0){F}');
      expect(tex).toContain('\\tkzDefPoint(3, 0){G}');
    });

    it('binds First/Second by tkz order in a divergent non-degenerate config', () => {
      const tex = exportTkz((k) => {
        k.define('O = Point(-4.36, 1.18)');
        k.define('C = Point(-0.88, 1.18)');
        k.define('c = Circle(O, C)');
        k.define('A = Point(-8.84, -5.23)');
        k.define('B = Point(-7.98, -2.35)');
        k.define('L = Line(A, B)');
        k.define('I = Intersection(L, c)');
      });
      // This exact configuration was compiled with tkz-euclide to settle
      // the convention: the kernel's first point (from A to B)
      // is (-7.42, -0.48) — I's point — but tkz's first point is
      // (-6.01, 4.24), the auto-labelled point. So I takes
      // \tkzGetSecondPoint and the auto-labelled point the FirstPoint;
      // a positional binding would swap them on the canvas.
      expect(tex).toContain('\\tkzInterLC(A,B)(O,C) \\tkzGetSecondPoint{I}');
      expect(tex).toMatch(/\\tkzInterLC\(A,B\)\(O,C\) \\tkzGetFirstPoint\{[A-Z]\}/);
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
      // tkz's first point is the TOP one here (the oriented-angle rule
      // at X from X→first-centre to X→second-centre — verified against
      // the bundle's tkz-euclide), while the kernel has the
      // bottom one first (right of the line from centre to centre): the binding
      // follows tkz, so G (the kernel's second point, on top) is
      // \tkzGetFirstPoint and F the second.
      expect(tex).toContain('\\tkzInterCC(A,Q)(B,P) \\tkzGetSecondPoint{F}');
      expect(tex).toContain('\\tkzInterCC(A,Q)(B,P) \\tkzGetFirstPoint{G}');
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
      // does not apply — fallback to the computed points, ordered
      // from A to B: (−2, 0) before (2, 0).
      expect(tex).toContain('% I = Intersection(L, c)[1]');
      expect(tex).toContain('\\tkzDefPoint(-2, 0){I}');
      expect(tex).toContain('\\tkzDefPoint(2, 0){J}');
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

  describe('output organisation', () => {
    it('lists free points first, then dependent declarations, then drawings', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('L = Line(A, B)');
        k.define('P = Point(1, 2)'); // free, but defined after L
        k.define('M = Midpoint(A, B)');
      });
      const freeA = tex.indexOf('\\tkzDefPoint(0, 0){A}');
      const freeP = tex.indexOf('\\tkzDefPoint(1, 2){P}');
      const mid = tex.indexOf('\\tkzDefMidPoint(A,B)');
      const drawLine = tex.indexOf('\\tkzDrawLine(A,B)');
      const drawPoints = tex.indexOf('\\tkzDrawPoints(');
      // All three sections are present, in order.
      expect(freeA).toBeGreaterThan(-1);
      expect(freeP).toBeGreaterThan(freeA);
      expect(mid).toBeGreaterThan(freeP); // P is free: before the Midpoint
      expect(drawLine).toBeGreaterThan(mid); // declarations before drawings
      expect(drawPoints).toBeGreaterThan(drawLine);
      // No drawing command precedes a declaration.
      expect(tex.indexOf('\\tkzDrawSegment')).toBe(-1);
    });

    it('keeps the DefLine of a derived line with the other declarations', () => {
      const tex = exportTkz((k) => {
        k.define('A = Point(0, 0)');
        k.define('B = Point(4, 0)');
        k.define('P = Point(1, 2)');
        k.define('L = Line(A, B)');
        k.define('M = Parallel(L, P)');
      });
      const def = tex.indexOf('\\tkzDefLine[parallel=through P]');
      const draw = tex.indexOf('\\tkzDrawLine(P,aux1)');
      expect(def).toBeGreaterThan(-1);
      expect(draw).toBeGreaterThan(def);
      // The declaration sits in the dependent-objects section: after the
      // free points, before any drawing command.
      expect(def).toBeGreaterThan(tex.indexOf('\\tkzDefPoint(4, 0){B}'));
      expect(def).toBeLessThan(tex.indexOf('\\tkzDrawLine(A,B)'));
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
      k.movePoint('A', -5, 1);
      k.movePoint('B', 5, 1);
    });
    expect(tex).not.toContain('does not exist');
    expect(tex).toContain('\\tkzInterLC');
    expect(tex).toContain('{F}');
  });
});

describe('toTkzEuclid with segments and circles', () => {
  // Compiled with the bundled tkz-euclide, \tkzGetFirstPoint is the point at
  // x = 1.91 here — for the line and the segment alike.
  const setup = ['O = Point(0, 0)', 'R = Point(2, 0)', 'c = Circle(O, R)', 'B = Point(3, 0.5)'];

  it('binds the points like those of the supporting line', () => {
    for (const command of ['Line', 'Segment']) {
      const k = new Kernel();
      for (const d of [...setup, 'A = Point(-3, 1)', `s = ${command}(A, B)`]) k.define(d);
      k.define('P = Intersection(s, c)[1]');
      k.define('Q = Intersection(s, c)[2]');
      const tex = toTkzEuclid(k.listObjects());
      expect(tex).toContain('\\tkzGetSecondPoint{P}');
      expect(tex).toContain('\\tkzGetFirstPoint{Q}');
    }
  });

  it('binds the only point on the segment by its position', () => {
    const k = new Kernel();
    for (const d of [...setup, 'A = Point(0, 0.75)', 's = Segment(A, B)']) k.define(d);
    k.define('Q = Intersection(s, c)[2]');
    expect(toTkzEuclid(k.listObjects())).toContain('\\tkzGetFirstPoint{Q}');
  });

  it('declares a redefined object after the newer ones it depends on', () => {
    const k = new Kernel();
    for (const d of ['A = Point(0, 0)', 'M = Point(1, 1)', 'C = Point(4, 0)']) k.define(d);
    k.update('M', 'M = Midpoint(A, C)');
    k.define('N = Midpoint(A, M)');
    k.update('A', 'A = Midpoint(Point(0, 0), C)');
    const tex = toTkzEuclid(k.listObjects());
    expect(tex.indexOf('{A}')).toBeLessThan(tex.indexOf('{M}'));
  });
});

describe('toTkzEuclid with hostile definitions', () => {
  it('keeps a definition on one comment line, whatever it contains', () => {
    const k = new Kernel();
    const object = k.define('x = 1');
    // The parser rejects these; the exporter must not rely on that.
    for (const br of ['\r', '\n', '\r\n', '\x0b', '\x0c', '\x85', '\u2028']) {
      const hostile = { ...object, definition: `x = 1 # a${br}\\input{evil}` };
      const tex = toTkzEuclid([hostile], { document: false });
      const lines = tex.trim().split(/[\p{Cc}\u2028\u2029]/u);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/^% /);
    }
  });
});

describe('angle marks', () => {
  const angle = (c: string, options = {}, setup?: (k: Kernel) => void) =>
    exportTkz(
      (k) => {
        for (const d of ['A = Point(4, 0)', 'B = Point(0, 0)', `C = ${c}`, 'w = Angle(A, B, C)']) {
          k.define(d);
        }
        setup?.(k);
      },
      { document: false, ...options },
    );

  it('exports an arc with the value, counterclockwise between the arms', () => {
    const above = angle('Point(3, 3)');
    expect(above).toContain('\\tkzDrawArc[R with nodes,line width=0.2pt,color=black](B,0.52)(A,C)');
    expect(above).toContain('\\tkzLabelAngle[dist=0.8](A,B,C){$45^{\\circ}$}');
    expect(angle('Point(3, -3)')).toContain('\\tkzDrawArc[R with nodes,line width=0.2pt,color=black](B,0.52)(C,A)');
  });

  it('marks right angles in the chosen style, without a value', () => {
    const square = angle('Point(0, 3)');
    expect(square).toContain('\\tkzMarkRightAngle[size=0.28,line width=0.2pt](A,B,C)');
    expect(square).not.toContain('\\circ');
    expect(angle('Point(0, 3)', { rightAngleStyle: 'arc-dot' })).toContain(
      '\\tkzMarkRightAngle[german,size=0.52,dotsize=0.1cm,line width=0.2pt](A,B,C)',
    );
  });

  it('follows the canvas zoom, the precision and the dragged value', () => {
    const tex = angle('Point(3, 1)', { viewportScale: 100, measurementPrecision: 0 });
    expect(tex).toContain('\\tkzDrawArc[R with nodes,line width=0.2pt,color=black](B,0.26)(A,C)');
    expect(tex).toContain('{$18^{\\circ}$}');
    // 0.8cm along the bisector (north-east), then 50px = 1cm right and up.
    const dragged = angle('Point(0, 3)', {}, (k) => {
      k.movePoint('C', -4, 0);
      k.setLabelOffset('w', { dx: 50, dy: -50 });
    });
    expect(dragged).toContain('\\node[label angle style] at ($(B)+(28.35pt,51.02pt)$) {$180^{\\circ}$};');
  });

  it('draws no arc for a zero angle, and nothing when a point is hidden', () => {
    const zero = angle('Point(2, 0)');
    expect(zero).not.toContain('\\tkzDrawArc');
    expect(zero).toContain('{$0^{\\circ}$}');
    const hidden = angle('Point(3, 3)', {}, (k) => k.setHidden('A', true));
    expect(hidden).not.toContain('\\tkzDrawArc');
  });
});

describe('hidden objects', () => {
  it('are defined for the objects built on them, but not drawn or labelled', () => {
    const tex = exportTkz((k) => {
      for (const d of [
        'A = Point(0, 0)',
        'B = Point(3, 0)',
        'C = Point(1, 2)',
        's = Segment(A, B)',
        't = Segment(A, C)',
        'l = Line(A, C)',
        'p = Perpendicular(l, B)',
        'c = Circle(A, B)',
        'X = Intersection(l, p)',
      ]) {
        k.define(d);
      }
      k.setLabelOffset('C', { dx: 5, dy: 5 });
      for (const label of ['C', 't', 'l', 'p', 'c']) k.setHidden(label, true);
    });
    expect(tex).toContain('\\tkzDefPoint(1, 2){C}');
    expect(tex).toContain('\\tkzInterLL(A,C)(B,aux1) \\tkzGetPoint{X}');
    const drawing = tex.split('\n').filter((line) => /^\\(tkzDraw|tkzLabel|node)/.test(line));
    expect(drawing).toEqual([
      '\\tkzDrawSegments(A,B)',
      '\\tkzDrawPoints(A,B,X)',
      '\\tkzLabelPoints(A,B,X)',
    ]);
  });
});

describe('line styles', () => {
  it('become options of the drawing commands, one segment list per style', () => {
    const tex = exportTkz((k) => {
      for (const d of [
        'A = Point(0, 0)',
        'B = Point(3, 0)',
        'C = Point(1, 2)',
        's = Segment(A, B)',
        't = Segment(B, C)',
        'u = Segment(A, C)',
        'l = Line(A, B)',
        'p = Parallel(l, C)',
        'c = Circle(A, B)',
      ]) {
        k.define(d);
      }
      for (const label of ['s', 'u']) k.setLineStyle(label, { dash: 'dashed' });
      k.setLineStyle('l', { color: 'green' });
      k.setLineStyle('p', { dash: 'dash-dotted', color: 'red' });
      k.setLineStyle('c', { dash: 'dotted' });
    });
    expect(tex).toContain('\\tkzDrawSegments[dashed](A,B A,C)');
    expect(tex).toContain('\\tkzDrawSegments(B,C)');
    expect(tex).toContain('\\tkzDrawLine[color=green!50!black](A,B)');
    expect(tex).toContain('\\tkzDrawLine[dash dot,color=red](C,aux1)');
    expect(tex).toContain('\\tkzDrawCircle[dotted](A,B)');
  });
});

it('exports line widths in pt', () => {
  const tex = exportTkz((k) => {
    for (const d of ['A = Point(0, 0)', 'B = Point(3, 0)', 'l = Line(A, B)', 'c = Circle(A, B)']) {
      k.define(d);
    }
    k.setLineStyle('l', { width: 'thin' });
    k.setLineStyle('c', { dash: 'dotted', width: 'thick', color: 'blue' });
  });
  expect(tex).toContain('\\tkzDrawLine[line width=0.1pt](A,B)');
  expect(tex).toContain(
    '\\tkzDrawCircle[dash pattern=on 0.6pt off 3pt,line width=0.6pt,color=blue](A,B)',
  );
});

describe('angle styles', () => {
  const angle = (style: AngleStyle, c = 'Point(3, 3)') =>
    exportTkz(
      (k) => {
        for (const d of ['A = Point(4, 0)', 'B = Point(0, 0)', `C = ${c}`, 'α_1 = Angle(A, B, C)']) k.define(d);
        k.setAngleStyle('α_1', style);
        k.setLineStyle('α_1', { color: 'red' });
      },
      { document: false },
    );

  it('draws further arcs outside the first, and the label outside them all', () => {
    const tex = angle({ mark: 'double-arc', label: 'name' });
    expect(tex).toContain('\\tkzDrawArc[R with nodes,line width=0.2pt,color=red](B,0.52)(A,C)');
    expect(tex).toContain('\\tkzDrawArc[R with nodes,line width=0.2pt,color=red](B,0.61)(A,C)');
    expect(tex).toContain('\\tkzLabelAngle[dist=0.89](A,B,C){$\\alpha_1$}');
  });

  it('draws ticks across the arc, around the bisector', () => {
    expect(angle({ mark: 'tick', label: 'none' })).toContain(
      '\\draw[shift={(B)},line width=0.2pt,color=red] (22.5:0.42) -- (22.5:0.62);',
    );
    expect(angle({ mark: 'triple-tick' }).match(/ -- /g)).toHaveLength(3);
    expect(angle({ label: 'none' })).not.toContain('tkzLabelAngle');
  });

  it('moves the arc of a narrow angle out to make room for ticks', () => {
    // 5.7 degrees: as far out as it goes.
    expect(angle({ mark: 'double-tick' }, 'Point(3, 0.3)')).toContain('](B,1.04)(A,C)');
    expect(angle({ mark: 'double-arc' }, 'Point(3, 0.3)')).toContain('](B,0.52)(A,C)');
  });

  it('puts the label inside an arc that has room for it', () => {
    const dist = (style: AngleStyle, c?: string) => /dist=([\d.]+)/.exec(angle(style, c))?.[1];
    expect(angle({ radius: 60 })).toContain('](B,1.2)(A,C)');
    expect(dist({})).toBe('0.8');
    expect(dist({ radius: 60 })).toBe('1.48'); // too tight for the value
    expect(dist({ radius: 60, label: 'name' })).toBe('0.8');
    expect(dist({ radius: 100 })).toBe('1.2');
    expect(dist({ radius: 100 }, 'Point(3, 0.3)')).toBe('2.28'); // too narrow
  });

  it('leaves a dragged label where it is when the arc grows', () => {
    const label = (radius: number) =>
      exportTkz((k) => {
        for (const d of ['A = Point(4, 0)', 'B = Point(0, 0)', 'C = Point(3, 3)', 'a = Angle(A, B, C)']) k.define(d);
        k.setLabelOffset('a', { dx: 5, dy: 5 });
        k.setAngleStyle('a', { radius });
      })
        .split('\n')
        .find((line) => line.includes('label angle style'));
    expect(label(26)).toBeDefined();
    expect(label(120)).toBe(label(26));
  });

  it('scales the right-angle marks', () => {
    expect(angle({ radius: 52 }, 'Point(0, 3)')).toContain('[size=0.56,line width=0.2pt,color=red]');
  });

  it('marks a right angle with the symbol alone unless told otherwise', () => {
    const symbol = '\\tkzMarkRightAngle[size=0.28,line width=0.2pt,color=red](A,B,C)';
    const right = (style: AngleStyle) => angle(style, 'Point(0, 3)');
    expect(right({})).toContain(symbol);
    expect(right({})).not.toMatch(/tkzDrawArc|\\draw|LabelAngle/);
    expect(right({ label: 'value' })).toContain(symbol);
    expect(right({ label: 'value' })).toContain('{$90^{\\circ}$}');
    const arc = right({ mark: 'arc', text: 'pi/2' });
    expect(arc).not.toContain('MarkRightAngle');
    expect(arc).toContain('\\tkzDrawArc');
    expect(arc).toContain('{$\\pi /2$}');
    expect(right({ mark: 'double-tick' })).toMatch(/tkzDrawArc[^]*\\draw/);
  });
});

it('labels points whose name is not LaTeX one by one', () => {
  const tex = exportTkz((k) => {
    for (const d of ['A = Point(0, 0)', 'A_1 = Point(1, 0)', 'P_12 = Point(2, 0)']) k.define(d);
  });
  expect(tex).toContain('\\tkzLabelPoints(A,A_1)');
  expect(tex).toContain('\\node[label style] at (P_12) {$P_{12}$};');
});

it('leaves circles in the gray of tkz-euclide unless they have a color', () => {
  const circle = (color: 'gray' | 'black') =>
    exportTkz((k) => {
      k.define('A = Point(0, 0)');
      k.define('B = Point(2, 0)');
      k.define('c = Circle(A, B)');
      k.setLineStyle('c', { color });
    });
  expect(circle('gray')).toContain('\\tkzDrawCircle(A,B)');
  expect(circle('black')).toContain('\\tkzDrawCircle[color=black](A,B)');
});
