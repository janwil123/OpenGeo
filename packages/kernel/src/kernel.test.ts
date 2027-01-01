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

import { beforeEach, describe, expect, it } from 'vitest';
import { Kernel } from './kernel.js';
import { loadConstruction, serializeConstruction } from './serialize.js';
import { ANGLE_RADIUS, type Circle2, type Line2, type Point2 } from './types.js';
import { isLine, isPoint } from './geometry.js';

function asPoint(value: unknown): Point2 {
  if (!isPoint(value)) throw new Error('expected a point');
  return value;
}

describe('Kernel', () => {
  let kernel: Kernel;

  beforeEach(() => {
    kernel = new Kernel();
  });

  describe('define', () => {
    it('creates points, lines, circles and numbers', () => {
      const a = kernel.define('A = Point(1, 2)');
      expect(a.kind).toBe('point');
      expect(a.value).toEqual({ kind: 'point', x: 1, y: 2 });

      const b = kernel.define('B = (4, 6)'); // tuple shorthand
      expect(asPoint(b.value)).toEqual({ kind: 'point', x: 4, y: 6 });

      const l = kernel.define('L = Line(A, B)');
      expect(l.kind).toBe('line');
      // Line through (1,2) and (4,6): slope 4/3 → 4x - 3y = -2
      const line = l.value as Line2;
      expect(line.a * 1 + line.b * 2).toBeCloseTo(line.c);
      expect(line.a * 4 + line.b * 6).toBeCloseTo(line.c);

      const c = kernel.define('c = Circle(A, 5)');
      expect(c.kind).toBe('circle');
      expect((c.value as Circle2).radius).toBe(5);

      const r = kernel.define('r = 2.5');
      expect(r.kind).toBe('number');
      expect(r.value).toBe(2.5);
    });

    it('auto-labels bare expressions with unused letters', () => {
      kernel.define('A = Point(0, 0)');
      const p = kernel.define('Point(3, 4)');
      expect(p.label).toBe('B'); // A is taken
      expect(p.kind).toBe('point');
    });

    it('auto-labels curves with lowercase letters and points with capitals', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      expect(kernel.define('Line(A, B)').label).toBe('a');
      expect(kernel.define('Segment(A, B)').label).toBe('b');
      expect(kernel.define('Circle(A, B)').label).toBe('c');
      // The case pools are independent: new points keep using capitals.
      expect(kernel.define('Point(1, 1)').label).toBe('C');
    });

    it('creates functions without evaluating them', () => {
      const f = kernel.define('f(x) = x^2');
      expect(f.kind).toBe('function');
      expect(f.value).toEqual({ kind: 'function', variable: 'x', expression: 'x^2' });
      expect(kernel.evalFunction('f', 3)).toBe(9);
      expect(kernel.evalFunction('f', -2)).toBe(4);
    });

    it('rejects duplicate labels', () => {
      kernel.define('A = Point(0, 0)');
      expect(() => kernel.define('A = Point(1, 1)')).toThrow(/already exists/i);
    });

    it('takes the midpoint of a segment with a single-argument Midpoint', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 2)');
      kernel.define('s = Segment(A, B)');
      const m = kernel.define('M = Midpoint(s)');
      expect(m.kind).toBe('point');
      expect(asPoint(m.value)).toEqual({ kind: 'point', x: 2, y: 1 });
      // The segment midpoint follows its endpoints.
      kernel.movePoint('A', 2, 0);
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 3, y: 1 });
    });

    it('builds a circle through three points (and follows them)', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(2, 0)');
      kernel.define('C = Point(0, 2)');
      const c = kernel.define('Circle(A, B, C)');
      expect(c.kind).toBe('circle');
      expect(c.label).toBe('a'); // curves get lowercase auto-labels
      const circleValue = c.value as Circle2;
      expect(circleValue.center).toEqual({ kind: 'point', x: 1, y: 1 });
      expect(circleValue.radius).toBeCloseTo(Math.SQRT2);
      kernel.movePoint('B', 4, 0);
      const moved = kernel.getObject('a').value as Circle2;
      expect(moved.center).toEqual({ kind: 'point', x: 2, y: 1 });
      expect(moved.radius).toBeCloseTo(Math.sqrt(5));
    });

    it('rejects a three-point Circle through collinear points', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(1, 0)');
      kernel.define('C = Point(2, 0)');
      expect(() => kernel.define('Circle(A, B, C)')).toThrow(/collinear/i);
    });

    it('rejects references to unknown objects', () => {
      expect(() => kernel.define('L = Line(A, B)')).toThrow(/Undefined symbol/i);
    });

    it('rejects invalid geometry arguments', () => {
      kernel.define('A = Point(0, 0)');
      expect(() => kernel.define('L = Line(A, 5)')).toThrow(/point/i);
    });
  });

  describe('rename', () => {
    it('renames an object and keeps lookups working', () => {
      kernel.define('A = Point(1, 2)');
      const renamed = kernel.rename('A', 'P');
      expect(renamed.label).toBe('P');
      expect(kernel.getObject('P').id).toBe(renamed.id);
      expect(kernel.getObject(renamed.id).label).toBe('P');
      expect(kernel.hasObject('A')).toBe(false);
    });

    it('rewrites dependent definitions, deps and recomputes them', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('M = Midpoint(A, B)');
      kernel.rename('A', 'P');
      const m = kernel.getObject('M');
      expect(m.definition).toBe('M = Midpoint(P, B)');
      expect(m.deps).toEqual(['P', 'B']);
      expect(asPoint(m.value)).toEqual({ kind: 'point', x: 2, y: 0 });
      kernel.movePoint('P', 2, 2);
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 3, y: 1 });
    });

    it('renames a function and rewrites its callers', () => {
      kernel.define('f(x) = x^2');
      kernel.define('A = f(3)');
      kernel.rename('f', 'g');
      expect(kernel.getObject('g').kind).toBe('function');
      expect(kernel.evalFunction('g', 5)).toBe(25);
      expect(kernel.getObject('A').definition).toBe('A = g(3)');
      expect(kernel.getObject('A').value).toBe(9);
    });

    it('rewrites CAS targets and placeholder refs', () => {
      kernel.define('f(x) = x^2');
      kernel.define('g(x) = Derivative(f)');
      kernel.rename('f', 'h');
      expect(kernel.getObject('g').cas?.targetLabel).toBe('h');
      expect(kernel.getObject('g').definition).toBe('g(x) = Derivative(h)');
      expect(kernel.evalFunction('g', 3)).toBe(6);
    });

    it('rewrites CAS placeholder refs in literal-form commands', () => {
      kernel.define('A = Point(3, 0)');
      kernel.define('g(x) = Simplify(x + A.x)');
      kernel.rename('A', 'P');
      expect(kernel.getObject('g').cas?.placeholders[0].ref).toBe('P.x');
      expect(kernel.evalFunction('g', 1)).toBe(4);
      kernel.movePoint('P', 10, 0);
      expect(kernel.evalFunction('g', 1)).toBe(11);
    });

    it('rejects renaming onto an existing label', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(1, 1)');
      expect(() => kernel.rename('A', 'B')).toThrow(/already exists/i);
      expect(kernel.getObject('A').label).toBe('A');
    });

    it('rejects invalid and reserved labels', () => {
      kernel.define('A = Point(0, 0)');
      expect(() => kernel.rename('A', '12')).toThrow(/Invalid label/i);
      expect(() => kernel.rename('A', 'Point')).toThrow(/reserved/i);
    });

    it('rejects renaming onto an existing label (no self-reference can arise)', () => {
      kernel.define('a = 2');
      kernel.define('b = a + 1');
      // "b" is taken, so renaming a → b is rejected before anything changes.
      expect(() => kernel.rename('a', 'b')).toThrow(/already exists/i);
      expect(kernel.getObject('a').label).toBe('a');
      expect(kernel.getObject('b').value).toBe(3);
    });

    it('renaming to the same label is a no-op', () => {
      kernel.define('A = Point(0, 0)');
      expect(kernel.rename('A', 'A').label).toBe('A');
    });

    it('is undoable and redoable', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('M = Midpoint(A, B)');
      kernel.rename('A', 'P');
      kernel.undo();
      expect(kernel.hasObject('A')).toBe(true);
      expect(kernel.hasObject('P')).toBe(false);
      expect(kernel.getObject('M').definition).toBe('M = Midpoint(A, B)');
      kernel.redo();
      expect(kernel.getObject('M').definition).toBe('M = Midpoint(P, B)');
    });
  });

  describe('reactive updates', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('L = Line(A, B)'); // y = 0
      kernel.define('M = Midpoint(A, B)');
    });

    it('recomputes direct dependents when a point moves', () => {
      kernel.movePoint('A', 1, 1);
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 2.5, y: 0.5 });
      const l = kernel.getObject('L').value as Line2;
      // Line through (1,1) and (4,0)
      expect(l.a * 1 + l.b * 1).toBeCloseTo(l.c);
      expect(l.a * 4 + l.b * 0).toBeCloseTo(l.c);
    });

    it('recomputes transitive dependents in topological order', () => {
      kernel.define('N = Midpoint(M, B)');
      kernel.movePoint('A', 2, 0);
      // M = midpoint((2,0), (4,0)) = (3, 0); N = midpoint((3,0), (4,0)) = (3.5, 0)
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 3, y: 0 });
      expect(asPoint(kernel.getObject('N').value)).toEqual({ kind: 'point', x: 3.5, y: 0 });
    });

    it('attaches a point to a line with Foot, and it follows the line', () => {
      const f = kernel.define('Foot(L, 1, 3)');
      expect(f.kind).toBe('point');
      // The attached point depends on the line (and the fixed coordinates).
      expect(f.deps).toEqual(['L']);
      // Foot of (1, 3) onto y = 0:
      expect(asPoint(f.value)).toEqual({ kind: 'point', x: 1, y: 0 });
      // Moving the line's endpoints moves the attached point, which stays
      // on the line.
      kernel.movePoint('A', 0, 2);
      const moved = asPoint(kernel.getObject(f.label).value);
      const l = kernel.getObject('L').value as Line2;
      expect(l.a * moved.x + l.b * moved.y).toBeCloseTo(l.c);
    });

    it('attaches a point to a circle with Foot, and it follows the circle', () => {
      kernel.define('O = Point(0, 0)');
      kernel.define('c = Circle(O, 3)');
      const f = kernel.define('Foot(c, 10, 0)');
      expect(f.kind).toBe('point');
      expect(f.deps).toEqual(['c']);
      expect(asPoint(f.value)).toEqual({ kind: 'point', x: 3, y: 0 });
      // Moving the circle's center moves the attached point, which stays
      // on the circle.
      kernel.movePoint('O', 1, 0);
      const moved = asPoint(kernel.getObject(f.label).value);
      const circle = kernel.getObject('c').value as Circle2;
      expect(
        Math.hypot(moved.x - circle.center.x, moved.y - circle.center.y),
      ).toBeCloseTo(circle.radius);
    });

    it('rejects moving non-points', () => {
      expect(() => kernel.movePoint('L', 1, 2)).toThrow(/not a point/i);
      expect(() => kernel.movePoint('A', NaN, 0)).toThrow(/finite/i);
    });

    it('rejects moving dependent points (they are fixed by their definition)', () => {
      // Fixture: A = (0,0), B = (4,0), L = Line(A,B), M = Midpoint(A,B) = (2,0).
      expect(() => kernel.movePoint('M', 1, 1)).toThrow(/dependent/i);
      // M stays put...
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 2, y: 0 });
      // ...while the free point still moves (and M follows).
      kernel.movePoint('A', 1, 1);
      expect(asPoint(kernel.getObject('A').value)).toEqual({ kind: 'point', x: 1, y: 1 });
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 2.5, y: 0.5 });
    });

    it('can redefine a dependent point into a free point via update', () => {
      kernel.update('M', 'M = Point(9, 9)');
      expect(kernel.getObject('M').deps).toEqual([]);
      kernel.movePoint('M', 1, 2); // now free
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 1, y: 2 });
    });

    it('notifies subscribers on mutation', () => {
      let calls = 0;
      const unsubscribe = kernel.subscribe(() => calls++);
      kernel.movePoint('A', 1, 1);
      expect(calls).toBe(1);
      expect(kernel.getVersion()).toBeGreaterThan(0);
      unsubscribe();
      kernel.movePoint('A', 2, 2);
      expect(calls).toBe(1);
    });
  });

  describe('functions and lazy evaluation', () => {
    it('evaluates functions against current dependency values', () => {
      kernel.define('A = Point(2, 0)');
      kernel.define('f(x) = x^2 + A.x');
      expect(kernel.evalFunction('f', 3)).toBe(11); // 9 + 2
      kernel.movePoint('A', 5, 0);
      expect(kernel.evalFunction('f', 3)).toBe(14); // 9 + 5 (lazy pick-up)
    });

    it('composes functions', () => {
      kernel.define('f(x) = x^2');
      kernel.define('g(x) = f(x) + 1');
      expect(kernel.evalFunction('g', 3)).toBe(10);
    });

    it('rejects evalFunction on non-functions', () => {
      kernel.define('A = Point(0, 0)');
      expect(() => kernel.evalFunction('A', 1)).toThrow(/not a function/i);
    });
  });

  describe('update', () => {
    it('redefines a point by label and recomputes downstream', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('M = Midpoint(A, B)');
      kernel.update('A', 'A = Point(2, 0)');
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 3, y: 0 });
      expect(kernel.getObject('A').definition).toBe('A = Point(2, 0)');
    });

    it('redefines a function expression', () => {
      kernel.define('f(x) = x^2');
      kernel.update('f', 'f(x) = 2 * x');
      expect(kernel.evalFunction('f', 5)).toBe(10);
    });

    it('rejects renaming through update', () => {
      kernel.define('A = Point(0, 0)');
      expect(() => kernel.update('A', 'B = Point(1, 1)')).toThrow(/rename/i);
    });

    it('rejects updates that would create a dependency cycle', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('C = Point(2, 0)');
      kernel.define('B = Midpoint(A, C)'); // B depends on A
      // Updating A to depend on B would close the cycle A → B → A.
      expect(() => kernel.update('A', 'A = Midpoint(B, C)')).toThrow(/cycle/i);
      // The kernel is unchanged after the rejected update.
      expect(asPoint(kernel.getObject('A').value)).toEqual({ kind: 'point', x: 0, y: 0 });
      expect(kernel.getObject('B').deps).toEqual(['A', 'C']);
    });
  });

  describe('removeObject (cascade)', () => {
    it('deletes the object and everything that depends on it', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('L = Line(A, B)');
      kernel.define('M = Midpoint(A, B)');
      kernel.define('N = Midpoint(M, B)'); // depends on M → transitively on A

      kernel.removeObject('A');
      expect(kernel.hasObject('A')).toBe(false);
      expect(kernel.hasObject('L')).toBe(false);
      expect(kernel.hasObject('M')).toBe(false);
      expect(kernel.hasObject('N')).toBe(false);
      // B is a free point: it does not depend on A, so it survives.
      expect(kernel.hasObject('B')).toBe(true);
      expect(kernel.listObjects()).toHaveLength(1);
    });

    it('keeps independent objects', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('Z = Point(9, 9)');
      kernel.removeObject('A');
      expect(kernel.hasObject('Z')).toBe(true);
      expect(kernel.hasObject('A')).toBe(false);
    });
  });

  describe('measurements', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(3, 4)');
      kernel.define('C = Point(3, 0)');
      kernel.define('s = Segment(A, B)');
    });

    it('marks a bare Distance(segment) as a length measurement', () => {
      const d = kernel.define('Distance(s)');
      expect(d.kind).toBe('number');
      expect(d.value).toBeCloseTo(5);
      expect(d.measurement).toBe('length');
      expect(d.deps).toEqual(['s']);
    });

    it('marks any bare Distance(...) as a length measurement', () => {
      expect(kernel.define('Distance(A, B)').measurement).toBe('length');
      const line = kernel.define('Line(A, B)');
      // Point-line distances are measurements too; the renderer simply
      // draws no mark for geometry it cannot anchor (see scene.test.ts).
      const d = kernel.define(`Distance(A, ${line.label})`);
      expect(d.kind).toBe('number');
      expect(d.measurement).toBe('length');
    });

    it('marks a bare Angle(...) as an angle measurement (arm, vertex, arm)', () => {
      const a = kernel.define('Angle(A, C, B)'); // right angle at C
      expect(a.kind).toBe('number');
      expect(a.value).toBeCloseTo(90);
      expect(a.measurement).toBe('angle');
      expect(a.deps).toEqual(['A', 'C', 'B']);
    });

    it('marks a bare Area(circle) as an area measurement', () => {
      const c = kernel.define('c = Circle(A, B)'); // radius 5
      const a = kernel.define('Area(c)');
      expect(a.kind).toBe('number');
      expect(a.value).toBeCloseTo(Math.PI * 25);
      expect(a.measurement).toBe('area');
      expect(a.deps).toEqual(['c']);
    });

    it('marks a bare Area(points...) as an area measurement (polygon vertices)', () => {
      // A(0,0), B(3,4), C(3,0): a right triangle with legs 3 and 4.
      const a = kernel.define('Area(A, B, C)');
      expect(a.kind).toBe('number');
      expect(a.value).toBeCloseTo(6);
      expect(a.measurement).toBe('area');
      expect(a.deps).toEqual(['A', 'B', 'C']);
    });

    it('keeps area measurements reactive', () => {
      const a = kernel.define('Area(A, B, C)');
      kernel.movePoint(kernel.getObject('C').id, 3, 6);
      // Triangle (0,0), (3,4), (3,6): base 2 on x = 3, height 3 → area 3.
      expect(kernel.getObject(a.label).value).toBeCloseTo(3);
    });

    it('does not mark composite expressions', () => {
      expect(kernel.define('2 * Distance(s)').measurement).toBeUndefined();
      expect(kernel.define('Distance(s) + 1').measurement).toBeUndefined();
      expect(kernel.define('Slope(A, B)').measurement).toBeUndefined();
    });

    it('keeps measurements reactive and re-marks them on update', () => {
      const d = kernel.define('Distance(s)');
      kernel.movePoint(kernel.getObject('B').id, 0, 1);
      expect(kernel.getObject(d.label).value).toBeCloseTo(1);

      // Redefining as a composite expression drops the measurement mark.
      kernel.update(d.label, '2 * Distance(s)');
      expect(kernel.getObject(d.label).measurement).toBeUndefined();
      kernel.update(d.label, 'Distance(s)');
      expect(kernel.getObject(d.label).measurement).toBe('length');
    });

    it('survives a serialization round-trip', () => {
      kernel.define('Angle(A, C, B)');
      kernel.define('Distance(s)');
      kernel.define('Area(A, B, C)');
      const reloaded = new Kernel();
      loadConstruction(reloaded, serializeConstruction(kernel));
      const angle = reloaded.listObjects().find((o) => o.measurement === 'angle');
      const length = reloaded.listObjects().find((o) => o.measurement === 'length');
      const area = reloaded.listObjects().find((o) => o.measurement === 'area');
      expect(angle?.value).toBeCloseTo(90);
      expect(length?.value).toBeCloseTo(5);
      expect(area?.value).toBeCloseTo(6);
    });
  });

  describe('pipe notation (|AB| lengths)', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(3, 0)');
      kernel.define('C = Point(3, 4)');
      kernel.define('s = Segment(A, B)');
    });

    it('defines arithmetic over segment lengths', () => {
      const x = kernel.define('x = |AB| / |BC|');
      expect(x.kind).toBe('number');
      expect(x.value).toBe(0.75); // |AB| = 3, |BC| = 4
      expect(x.deps).toEqual(['A', 'B', 'C']);
      // A composite expression — no measurement mark.
      expect(x.measurement).toBeUndefined();
    });

    it('stays reactive: moving a point updates the value', () => {
      const x = kernel.define('x = |AB| / |BC|');
      kernel.movePoint('B', 6, 0); // |AB| = 6, |BC| = dist((6,0), (3,4)) = 5
      expect(kernel.getObject(x.label).value).toBeCloseTo(1.2);
    });

    it('supports the single-label form for a segment', () => {
      const x = kernel.define('x = |s|');
      expect(x.value).toBeCloseTo(3);
      expect(x.deps).toEqual(['s']);
      kernel.movePoint('A', 0, 4); // |s| = 5 now
      expect(kernel.getObject(x.label).value).toBeCloseTo(5);
    });

    it('evaluates the notation one-off', () => {
      expect(kernel.evaluate('|AB|')).toBe(3);
      expect(kernel.evaluate('|AB| / |BC|')).toBeCloseTo(0.75);
    });

    it('reports undefined points in the notation', () => {
      expect(() => kernel.define('x = |PQ|')).toThrow(/undefined symbol/i);
    });

    it('keeps the notation in the definition and survives a round-trip', () => {
      const x = kernel.define('x = |AB| / |BC|');
      expect(x.definition).toBe('x = |AB| / |BC|');
      const reloaded = new Kernel();
      loadConstruction(reloaded, serializeConstruction(kernel));
      expect(reloaded.getObject('x').value).toBeCloseTo(0.75);
      expect(reloaded.getObject('x').definition).toBe('x = |AB| / |BC|');
    });
  });

  describe('text boxes (defineText / setTextAnchor)', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(3, 0)');
      kernel.define('C = Point(3, 4)');
    });

    it('creates a reactive number object anchored on the canvas', () => {
      const box = kernel.defineText('|AB| / |BC|', { x: 1, y: 2 });
      expect(box.kind).toBe('number');
      expect(box.value).toBe(0.75);
      expect(box.textAnchor).toEqual({ x: 1, y: 2 });
      expect(box.deps).toEqual(['A', 'B', 'C']);
    });

    it('recomputes when the geometry moves, keeping the anchor', () => {
      const box = kernel.defineText('|AB|', { x: 1, y: 2 });
      kernel.movePoint('B', 6, 0);
      expect(kernel.getObject(box.label).value).toBe(6);
      expect(kernel.getObject(box.label).textAnchor).toEqual({ x: 1, y: 2 });
    });

    it('rejects expressions that are not numbers, creating nothing', () => {
      expect(() => kernel.defineText('A', { x: 0, y: 0 })).toThrow(/number/i);
      expect(() => kernel.defineText('Line(A, B)', { x: 0, y: 0 })).toThrow(/line/i);
      expect(kernel.listObjects()).toHaveLength(3); // only the beforeEach points
    });

    it('rejects non-finite anchors', () => {
      expect(() => kernel.defineText('|AB|', { x: Infinity, y: 0 })).toThrow(/finite/i);
      expect(kernel.listObjects()).toHaveLength(3);
    });

    it('moves the anchor (setTextAnchor), undoable', () => {
      const box = kernel.defineText('|AB|', { x: 1, y: 2 });
      kernel.setTextAnchor(box.label, { x: 5, y: 6 });
      expect(kernel.getObject(box.label).textAnchor).toEqual({ x: 5, y: 6 });
      kernel.undo();
      expect(kernel.getObject(box.label).textAnchor).toEqual({ x: 1, y: 2 });
    });

    it('a whole drag undoes as one step (transaction)', () => {
      const box = kernel.defineText('|AB|', { x: 0, y: 0 });
      kernel.beginTransaction();
      kernel.setTextAnchor(box.label, { x: 1, y: 1 });
      kernel.setTextAnchor(box.label, { x: 2, y: 2 });
      kernel.endTransaction();
      kernel.undo();
      expect(kernel.getObject(box.label).textAnchor).toEqual({ x: 0, y: 0 });
    });

    it('rejects setTextAnchor on a non-number object', () => {
      expect(() => kernel.setTextAnchor('A', { x: 0, y: 0 })).toThrow(/number object/i);
    });

    it('editing the expression keeps the box (update path)', () => {
      const box = kernel.defineText('|AB|', { x: 1, y: 1 });
      kernel.update(box.label, '|AB| + |BC|');
      const updated = kernel.getObject(box.label);
      expect(updated.value).toBe(7); // |AB| = 3, |BC| = 4
      expect(updated.textAnchor).toEqual({ x: 1, y: 1 });
    });
  });

  describe('label offsets', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
    });

    it('sets and clears a label offset', () => {
      expect(kernel.getObject('A').labelOffset).toBeUndefined();
      kernel.setLabelOffset('A', { dx: 12, dy: -8 });
      expect(kernel.getObject('A').labelOffset).toEqual({ dx: 12, dy: -8 });
      // Objects can be addressed by label or id.
      kernel.setLabelOffset(kernel.getObject('A').id, { dx: 0, dy: 0 });
      expect(kernel.getObject('A').labelOffset).toEqual({ dx: 0, dy: 0 });
      kernel.setLabelOffset('A', null);
      expect(kernel.getObject('A').labelOffset).toBeUndefined();
    });

    it('is undoable', () => {
      kernel.setLabelOffset('B', { dx: 5, dy: 5 });
      kernel.undo();
      expect(kernel.getObject('B').labelOffset).toBeUndefined();
      kernel.redo();
      expect(kernel.getObject('B').labelOffset).toEqual({ dx: 5, dy: 5 });
    });

    it('rejects non-finite offsets', () => {
      expect(() => kernel.setLabelOffset('A', { dx: NaN, dy: 0 })).toThrow(/finite/i);
      expect(kernel.getObject('A').labelOffset).toBeUndefined();
    });
  });

  describe('hiding', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('s = Segment(A, B)');
    });

    it('toggles the hidden flag', () => {
      expect(kernel.getObject('A').hidden).toBeUndefined();
      kernel.setHidden('A', true);
      expect(kernel.getObject('A').hidden).toBe(true);
      // Objects can be addressed by label or id.
      kernel.setHidden(kernel.getObject('A').id, false);
      expect(kernel.getObject('A').hidden).toBeUndefined();
    });

    it('is undoable', () => {
      kernel.setHidden('B', true);
      kernel.undo();
      expect(kernel.getObject('B').hidden).toBeUndefined();
      kernel.redo();
      expect(kernel.getObject('B').hidden).toBe(true);
    });

    it('records no undo step when the state does not change', () => {
      kernel.setHidden('A', false); // already shown — records nothing
      kernel.setHidden('A', true); // one undo step
      kernel.setHidden('A', true); // already hidden — records nothing
      kernel.undo(); // back to “shown”, not to another hidden step
      expect(kernel.getObject('A').hidden).toBeUndefined();
    });

    it('does not hide dependents; hidden objects keep computing', () => {
      kernel.setHidden('A', true);
      expect(kernel.getObject('s').hidden).toBeUndefined();
      // Moving the hidden point still updates its dependents.
      kernel.movePoint('A', 1, 0);
      const segment = kernel.getObject('s').value as { p1: { x: number; y: number } };
      expect(segment.p1.x).toBeCloseTo(1);
    });

    it('rejects unknown objects', () => {
      expect(() => kernel.setHidden('nope', true)).toThrow(/unknown object/i);
    });
  });

  describe('greek labels', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('C = Point(4, 4)');
    });

    it('auto-labels angles with Greek letters', () => {
      const first = kernel.define('Angle(A, B, C)');
      expect(first.label).toBe('α');
      expect(first.measurement).toBe('angle');
      const second = kernel.define('Angle(B, C, A)');
      expect(second.label).toBe('β');
    });

    it('accepts Greek letters in explicit labels and references', () => {
      const p = kernel.define('δ = Point(1, 2)');
      expect(p.label).toBe('δ');
      expect(p.kind).toBe('point');
      kernel.define('θ = 2.5');
      expect(kernel.getObject('θ').kind).toBe('number');
      // Greek labels work as references in expressions.
      const d = kernel.define('Distance(A, δ)');
      expect(d.value).toBeCloseTo(Math.hypot(1, 2));
      // …and as function variables.
      const f = kernel.define('g(θ) = θ^2 + δ.x');
      expect(f.kind).toBe('function');
      expect(kernel.evalFunction('g', 2)).toBeCloseTo(4 + 1);
    });

    it('renames to and from Greek labels, rewriting references', () => {
      kernel.define('M = Midpoint(A, B)');
      kernel.rename('A', 'γ');
      expect(kernel.hasObject('γ')).toBe(true);
      expect(kernel.getObject('M').definition).toBe('M = Midpoint(γ, B)');
      expect(kernel.getObject('M').deps).toEqual(['γ', 'B']);
      // A Greek label can be renamed again; the angle built on γ keeps working.
      const angle = kernel.define('Angle(γ, B, C)'); // auto-label α
      expect(angle.label).toBe('α');
      kernel.rename(angle.label, 'Ω');
      expect(kernel.hasObject('Ω')).toBe(true);
      expect(kernel.getObject('Ω').deps).toEqual(['γ', 'B', 'C']);
    });
  });

  describe('intersection points', () => {
    beforeEach(() => {
      kernel.define('O = Point(0, 0)');
      kernel.define('R = Point(3, 0)');
      kernel.define('c = Circle(O, R)');
      kernel.define('A = Point(-5, 0)');
      kernel.define('B = Point(5, 0)');
      kernel.define('L = Line(A, B)');
    });

    it('creates one independently named point per intersection', () => {
      const before = kernel.listObjects().map((o) => o.label);
      const first = kernel.define('Intersection(L, c)');
      const createdLabels = kernel
        .listObjects()
        .map((o) => o.label)
        .filter((label) => !before.includes(label));
      expect(createdLabels).toHaveLength(2);
      expect(createdLabels[0]).toBe(first.label);

      const firstObject = kernel.getObject(first.label);
      expect(firstObject.kind).toBe('point');
      expect(firstObject.definition).toBe(
        `${first.label} = Intersection(L, c)[1]`,
      );
      expect(firstObject.deps).toEqual(['L', 'c']);
      // Along the line: A is in the west, so (−3, 0) comes before (3, 0).
      expect(asPoint(firstObject.value)).toEqual({ kind: 'point', x: -3, y: 0 });

      const second = kernel.getObject(createdLabels[1]);
      expect(second.definition).toBe(
        `${second.label} = Intersection(L, c)[2]`,
      );
      expect(second.deps).toEqual(['L', 'c']);
      expect(asPoint(second.value)).toEqual({ kind: 'point', x: 3, y: 0 });
    });

    it('gives an explicit label to the first point', () => {
      const first = kernel.define('I = Intersection(L, c)');
      expect(first.label).toBe('I');
      expect(kernel.listObjects()).toHaveLength(8);
    });

    it('records nonexistent points when the objects do not intersect', () => {
      kernel.define('P9 = Point(0, 9)');
      kernel.define('Q9 = Point(5, 9)');
      kernel.define('L2 = Line(P9, Q9)');
      // No throw: both candidates are recorded as nonexistent points —
      // nothing is drawn for them, and they come to life when the geometry
      // intersects (the GeoGebra behaviour).
      const before = kernel.listObjects().length;
      const first = kernel.define('Intersection(L2, c)');
      expect(kernel.listObjects()).toHaveLength(before + 2);
      expect(first.kind).toBe('point');
      expect(first.value).toBeNull();
      const second = kernel.listObjects()[kernel.listObjects().length - 1];
      expect(second.value).toBeNull();
      expect(second.definition).toBe(`${second.label} = Intersection(L2, c)[2]`);
      // One undo step removes both candidates.
      kernel.undo();
      expect(kernel.listObjects()).toHaveLength(before);
      // Moving the line into the circle brings them to life.
      kernel.redo();
      expect(kernel.getObject(first.label).value).toBeNull();
      kernel.movePoint('P9', 0, 1);
      expect(isPoint(kernel.getObject(first.label).value)).toBe(true);
      expect(isPoint(kernel.getObject(second.label).value)).toBe(true);
    });

    it('supports the indexed form as an ordinary, reactive definition', () => {
      const f = kernel.define('F = Intersection(L, c)[1]');
      expect(f.kind).toBe('point');
      expect(asPoint(f.value)).toEqual({ kind: 'point', x: -3, y: 0 });
      expect(f.deps).toEqual(['L', 'c']);
      // Reactive: moving the circle's centre moves the point — the circle
      // is defined through R, so its radius grows to dist((0,1), (3,0)) =
      // √10, and the intersections with y = 0 move to (±3, 0).
      kernel.movePoint('O', 0, 1);
      const moved = asPoint(kernel.getObject('F').value);
      expect(moved.x).toBeCloseTo(-3); // still the first point from A to B
      expect(moved.y).toBeCloseTo(0);
      expect(Math.hypot(moved.x, moved.y - 1)).toBeCloseTo(Math.sqrt(10));
    });

    it('keeps the points independent: deleting one leaves the other', () => {
      kernel.define('F = Intersection(L, c)[1]');
      kernel.define('G = Intersection(L, c)[2]');
      kernel.removeObject('F');
      expect(kernel.hasObject('F')).toBe(false);
      expect(kernel.hasObject('G')).toBe(true);
    });

    it('replays through serialization', () => {
      kernel.define('F = Intersection(L, c)[1]');
      kernel.define('G = Intersection(L, c)[2]');
      const reloaded = new Kernel();
      loadConstruction(reloaded, serializeConstruction(kernel));
      expect(reloaded.getObject('F').value).toEqual(
        kernel.getObject('F').value,
      );
      expect(reloaded.getObject('G').value).toEqual(
        kernel.getObject('G').value,
      );
    });

    it('creates both points in one undo step', () => {
      const before = kernel.listObjects().length;
      kernel.define('Intersection(L, c)');
      expect(kernel.listObjects()).toHaveLength(before + 2);
      kernel.undo();
      expect(kernel.listObjects()).toHaveLength(before);
    });

    it('refuses to redefine an object as a bare point-list intersection', () => {
      expect(() => kernel.update('A', 'Intersection(L, c)')).toThrow(
        /new points/i,
      );
    });
  });

  describe('nonexistent intersection points', () => {
    beforeEach(() => {
      kernel.define('O = Point(0, 0)');
      kernel.define('R = Point(3, 0)');
      kernel.define('c = Circle(O, R)');
      kernel.define('A = Point(-5, 0)');
      kernel.define('B = Point(5, 0)');
      kernel.define('L = Line(A, B)');
    });

    it('disappears when the line moves out of the circle and reappears when it moves back', () => {
      kernel.define('F = Intersection(L, c)[1]');
      kernel.define('G = Intersection(L, c)[2]');
      expect(asPoint(kernel.getObject('F').value)).toEqual({ kind: 'point', x: -3, y: 0 });
      expect(asPoint(kernel.getObject('G').value)).toEqual({ kind: 'point', x: 3, y: 0 });

      // Drag the line up, out of the circle: the points become nonexistent.
      // The move must not throw — the old behaviour (mathjs "index out of
      // range" from the empty intersection list) broke the drag entirely.
      kernel.movePoint('A', -5, 5);
      kernel.movePoint('B', 5, 5);
      expect(kernel.getObject('F').value).toBeNull();
      expect(kernel.getObject('G').value).toBeNull();

      // …and back down into the circle: the points reappear.
      kernel.movePoint('A', -5, 0);
      kernel.movePoint('B', 5, 0);
      expect(asPoint(kernel.getObject('F').value)).toEqual({ kind: 'point', x: -3, y: 0 });
      expect(asPoint(kernel.getObject('G').value)).toEqual({ kind: 'point', x: 3, y: 0 });
    });

    it('keeps the second candidate nonexistent while the line is tangent', () => {
      // The line y = 3 is tangent to the circle (radius 3) at (0, 3).
      kernel.define('T1 = Point(-2, 3)');
      kernel.define('T2 = Point(2, 3)');
      kernel.define('Lt = Line(T1, T2)');
      kernel.define('F = Intersection(Lt, c)[1]');
      kernel.define('G = Intersection(Lt, c)[2]');
      expect(asPoint(kernel.getObject('F').value).y).toBeCloseTo(3);
      expect(kernel.getObject('G').value).toBeNull();
      // Move the line down into a secant: both points appear.
      kernel.movePoint('T1', -2, 0);
      kernel.movePoint('T2', 2, 0);
      expect(isPoint(kernel.getObject('G').value)).toBe(true);
      expect(asPoint(kernel.getObject('G').value)).toEqual({ kind: 'point', x: 3, y: 0 });
    });

    it('makes a line∩line point nonexistent when the lines turn parallel, and back', () => {
      // Ml: y = x + 1 meets L (y = 0) at (−1, 0).
      kernel.define('M1 = Point(0, 1)');
      kernel.define('M2 = Point(2, 3)');
      kernel.define('Ml = Line(M1, M2)');
      kernel.define('X = Intersection(L, Ml)');
      expect(asPoint(kernel.getObject('X').value)).toEqual({ kind: 'point', x: -1, y: 0 });
      // Turn Ml parallel to L: X becomes nonexistent — no error, no blocking.
      kernel.movePoint('M2', 2, 1);
      expect(kernel.getObject('X').value).toBeNull();
      // Turn it back: X reappears at its old place.
      kernel.movePoint('M2', 2, 3);
      expect(asPoint(kernel.getObject('X').value)).toEqual({ kind: 'point', x: -1, y: 0 });
    });

    it('propagates nonexistence to dependent objects, and back', () => {
      kernel.define('F = Intersection(L, c)[1]');
      kernel.define('Mid = Midpoint(F, B)');
      expect(isPoint(kernel.getObject('Mid').value)).toBe(true);
      // Move the line out of the circle: F — and with it Mid — become
      // nonexistent (recomputation skips them; nothing throws).
      kernel.movePoint('A', -5, 5);
      kernel.movePoint('B', 5, 5);
      expect(kernel.getObject('F').value).toBeNull();
      expect(kernel.getObject('Mid').value).toBeNull();
      // …and back in: both recompute to life.
      kernel.movePoint('A', -5, 0);
      kernel.movePoint('B', 5, 0);
      expect(isPoint(kernel.getObject('Mid').value)).toBe(true);
    });

    it('defines objects on a nonexistent point as nonexistent, with the kind from the definition', () => {
      kernel.define('P9 = Point(0, 9)');
      kernel.define('Q9 = Point(5, 9)');
      kernel.define('L2 = Line(P9, Q9)');
      kernel.define('F = Intersection(L2, c)[1]');
      expect(kernel.getObject('F').value).toBeNull();

      // The kind follows from the definition's head; the value is nonexistent.
      const mid = kernel.define('Mid = Midpoint(F, B)');
      expect(mid.kind).toBe('point');
      expect(mid.value).toBeNull();
      const l3 = kernel.define('L3 = Line(F, B)');
      expect(l3.kind).toBe('line');
      expect(l3.value).toBeNull();
      expect(kernel.define('Q = 2 * F.x + 1')).toMatchObject({ kind: 'number', value: null });
      expect(kernel.define('R9 = Rotate(F, B, 90)')).toMatchObject({ kind: 'point', value: null });
      expect(kernel.define('L9 = Bisector(F, B, P9)')).toMatchObject({ kind: 'line', value: null });

      // When the intersection appears, the dependents spring to life.
      kernel.movePoint('P9', 0, 1);
      expect(isPoint(kernel.getObject('F').value)).toBe(true);
      expect(isPoint(kernel.getObject('Mid').value)).toBe(true);
      expect(isLine(kernel.getObject('L3').value)).toBe(true);
    });

    it('keeps functions over a nonexistent point definable (they are lazy)', () => {
      kernel.define('P9 = Point(0, 9)');
      kernel.define('Q9 = Point(5, 9)');
      kernel.define('L2 = Line(P9, Q9)');
      kernel.define('F = Intersection(L2, c)[1]');
      const f = kernel.define('f(x) = x^2 + F.x');
      expect(f.kind).toBe('function');
      // Once F exists, the function evaluates against its current value.
      kernel.movePoint('P9', 0, 1);
      expect(kernel.evalFunction('f', 2)).toBeCloseTo(
        4 + asPoint(kernel.getObject('F').value).x,
      );
    });

    it('redefining an intersection onto a missing one makes the point nonexistent', () => {
      kernel.define('F = Intersection(L, c)[1]');
      kernel.define('Mid = Midpoint(F, B)');
      kernel.define('P9 = Point(0, 9)');
      kernel.define('Q9 = Point(5, 9)');
      kernel.define('L2 = Line(P9, Q9)');
      kernel.update('F', 'F = Intersection(L2, c)[1]');
      expect(kernel.getObject('F').value).toBeNull();
      // The dependent went nonexistent with its source.
      expect(kernel.getObject('Mid').value).toBeNull();
    });

    it('intersects a segment with a circle: only the part on the segment counts', () => {
      // The segment runs from inside to outside the circle (radius 3).
      kernel.define('S1 = Point(1, 0)');
      kernel.define('S2 = Point(5, 0)');
      kernel.define('s = Segment(S1, S2)');
      kernel.define('F = Intersection(s, c)[1]');
      kernel.define('G = Intersection(s, c)[2]');
      // The supporting line y = 0 meets the circle at (±3, 0); only (3, 0)
      // lies on the segment. It is the second point from S1 to S2, and keeps
      // that number although the first one does not exist.
      expect(kernel.getObject('F').value).toBeNull();
      expect(asPoint(kernel.getObject('G').value)).toEqual({ kind: 'point', x: 3, y: 0 });
      // Extend the segment over the whole circle: both points appear.
      kernel.movePoint('S1', -5, 0);
      expect(asPoint(kernel.getObject('F').value)).toEqual({ kind: 'point', x: -3, y: 0 });
      expect(asPoint(kernel.getObject('G').value)).toEqual({ kind: 'point', x: 3, y: 0 });
    });

    it('intersects a segment with a line: the meeting point must lie on the segment', () => {
      kernel.define('S1 = Point(0, 0)');
      kernel.define('S2 = Point(4, 0)');
      kernel.define('s = Segment(S1, S2)');
      kernel.define('V1 = Point(2, -3)');
      kernel.define('V2 = Point(2, 3)');
      kernel.define('Vl = Line(V1, V2)'); // x = 2 — meets the segment at (2, 0)
      kernel.define('X = Intersection(s, Vl)');
      expect(asPoint(kernel.getObject('X').value)).toEqual({ kind: 'point', x: 2, y: 0 });
      // Move the line past the segment's end: X becomes nonexistent.
      kernel.movePoint('V1', 6, -3);
      kernel.movePoint('V2', 6, 3);
      expect(kernel.getObject('X').value).toBeNull();
      // …and back onto the segment: X reappears.
      kernel.movePoint('V1', 2, -3);
      kernel.movePoint('V2', 2, 3);
      expect(asPoint(kernel.getObject('X').value)).toEqual({ kind: 'point', x: 2, y: 0 });
    });

    it('intersects two segments: the meeting point must lie on both', () => {
      kernel.define('S1 = Point(0, 0)');
      kernel.define('S2 = Point(4, 0)');
      kernel.define('s1 = Segment(S1, S2)');
      kernel.define('V1 = Point(2, -3)');
      kernel.define('V2 = Point(2, 3)');
      kernel.define('s2 = Segment(V1, V2)'); // crosses s1 at (2, 0)
      kernel.define('X = Intersection(s1, s2)');
      expect(asPoint(kernel.getObject('X').value)).toEqual({ kind: 'point', x: 2, y: 0 });
      // Move s2 past the end of s1: the segments no longer meet — X becomes
      // nonexistent, and the drag is not blocked.
      kernel.movePoint('V1', 6, -3);
      kernel.movePoint('V2', 6, 3);
      expect(kernel.getObject('X').value).toBeNull();
      // …and back onto s1: X reappears at its new position.
      kernel.movePoint('V1', 3, -3);
      kernel.movePoint('V2', 3, 3);
      expect(asPoint(kernel.getObject('X').value)).toEqual({ kind: 'point', x: 3, y: 0 });
    });

    it('defines a segment intersection that does not exist yet — it springs to life on a move', () => {
      // Two disjoint segments: the intersection is recorded nonexistent.
      kernel.define('S1 = Point(0, 0)');
      kernel.define('S2 = Point(1, 0)');
      kernel.define('s1 = Segment(S1, S2)');
      kernel.define('V1 = Point(5, -3)');
      kernel.define('V2 = Point(5, 3)');
      kernel.define('s2 = Segment(V1, V2)');
      kernel.define('X = Intersection(s1, s2)');
      expect(kernel.getObject('X').value).toBeNull();
      // Dependents of a nonexistent point are nonexistent too.
      const mid = kernel.define('Mid = Midpoint(X, S1)');
      expect(mid.value).toBeNull();
      // Move s2 onto s1: X — and with it Mid — springs to life.
      kernel.movePoint('V1', 0.5, -3);
      kernel.movePoint('V2', 0.5, 3);
      expect(asPoint(kernel.getObject('X').value)).toEqual({ kind: 'point', x: 0.5, y: 0 });
      expect(asPoint(kernel.getObject('Mid').value)).toEqual({ kind: 'point', x: 0.25, y: 0 });
      // The indexed form addresses the same point.
      kernel.define('Y = Intersection(s1, s2)[1]');
      expect(asPoint(kernel.getObject('Y').value)).toEqual({ kind: 'point', x: 0.5, y: 0 });
    });

    it('replays nonexistent points through serialization', () => {
      kernel.define('P9 = Point(0, 9)');
      kernel.define('Q9 = Point(5, 9)');
      kernel.define('L2 = Line(P9, Q9)');
      kernel.define('F = Intersection(L2, c)[1]');
      kernel.define('G = Intersection(L2, c)[2]');
      expect(kernel.getObject('F').value).toBeNull();

      const reloaded = new Kernel();
      loadConstruction(reloaded, serializeConstruction(kernel));
      expect(reloaded.getObject('F').value).toBeNull();
      expect(reloaded.getObject('G').value).toBeNull();
      expect(reloaded.getObject('F').definition).toBe('F = Intersection(L2, c)[1]');

      // The reloaded construction is reactive too: moving the line into the
      // circle brings the points to life.
      reloaded.movePoint('P9', 0, 1);
      expect(isPoint(reloaded.getObject('F').value)).toBe(true);
      expect(isPoint(reloaded.getObject('G').value)).toBe(true);
    });
  });

  describe('attached points (moving along a line, segment or circle)', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('L = Line(A, B)');
    });

    it('slides a point along a line and rewrites its definition', () => {
      kernel.define('P = Foot(L, 1, 5)');
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 1, y: 0 });
      kernel.moveAttachedPoint('P', 3, 7);
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 3, y: 0 });
      expect(kernel.getObject('P').definition).toBe('P = Foot(L, 3, 7)');
      expect(kernel.getObject('P').rhs).toBe('Foot(L, 3, 7)');
      // Still reactive: moving A tilts the line, and P stays on it.
      kernel.movePoint('A', 0, 2);
      const moved = asPoint(kernel.getObject('P').value);
      const line = kernel.getObject('L').value as Line2;
      expect(line.a * moved.x + line.b * moved.y).toBeCloseTo(line.c);
    });

    it('keeps a point on its segment: the slide is clamped to the endpoints', () => {
      kernel.define('s = Segment(A, B)');
      kernel.define('P = Foot(s, 2, 3)');
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 2, y: 0 });
      // Dragging far beyond the right endpoint keeps the point on the
      // segment — it cannot be moved outside of it.
      kernel.moveAttachedPoint('P', 100, 50);
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 4, y: 0 });
      // …and beyond the left endpoint.
      kernel.moveAttachedPoint('P', -100, -50);
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 0, y: 0 });
      // Back inside, it slides freely again.
      kernel.moveAttachedPoint('P', 1.5, 0.25);
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 1.5, y: 0 });
    });

    it('slides a point around a circle', () => {
      kernel.define('c = Circle(A, 2)');
      kernel.define('P = Foot(c, 5, 0)');
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 2, y: 0 });
      kernel.moveAttachedPoint('P', 0, 5);
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 0, y: 2 });
      // The point stays on the circle at every position.
      kernel.moveAttachedPoint('P', -3, 4);
      const p = asPoint(kernel.getObject('P').value);
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(2);
    });

    it('recomputes downstream objects; a drag undoes as one step', () => {
      kernel.define('P = Foot(L, 1, 5)');
      kernel.define('M = Midpoint(P, B)');
      kernel.beginTransaction();
      kernel.moveAttachedPoint('P', 3, 7);
      kernel.endTransaction();
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 3.5, y: 0 });
      kernel.undo();
      expect(asPoint(kernel.getObject('P').value)).toEqual({ kind: 'point', x: 1, y: 0 });
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 2.5, y: 0 });
    });

    it('moves a point the point tool attached (bare, auto-labelled Foot)', () => {
      // The canvas point tool defines bare Foot(...) expressions.
      const p = kernel.define('Foot(L, 2, 5)');
      expect(p.kind).toBe('point');
      expect(kernel.canMoveAlong(p)).toBe(true);
      kernel.moveAttachedPoint(p.label, 3.5, 0.5);
      expect(asPoint(kernel.getObject(p.label).value)).toEqual({
        kind: 'point',
        x: 3.5,
        y: 0,
      });
    });

    it('refuses to move points that are not attached', () => {
      kernel.define('M = Midpoint(A, B)');
      kernel.define('Q = Point(1, 1)');
      kernel.define('r = 2');
      kernel.define('R = Foot(L, r, 3)'); // anchor references an object
      expect(kernel.canMoveAlong(kernel.getObject('M'))).toBe(false);
      expect(kernel.canMoveAlong(kernel.getObject('Q'))).toBe(false);
      expect(kernel.canMoveAlong(kernel.getObject('R'))).toBe(false);
      expect(() => kernel.moveAttachedPoint('M', 1, 1)).toThrow(/attached/i);
      expect(() => kernel.moveAttachedPoint('Q', 1, 1)).toThrow(/attached/i);
      expect(() => kernel.moveAttachedPoint('R', 1, 1)).toThrow(/attached/i);
      // The object-reference anchor is edited through update, not dragged.
      expect(kernel.getObject('R').deps).toEqual(['L', 'r']);
    });

    it('refuses to move when the object no longer exists as geometry', () => {
      // The line's defining point is a nonexistent intersection, so the
      // line — and with it the attached point — goes nonexistent.
      kernel.define('c = Circle(A, 3)');
      kernel.define('P9 = Point(0, 9)');
      kernel.define('Q9 = Point(5, 9)');
      kernel.define('L2 = Line(P9, Q9)');
      kernel.define('F = Intersection(L2, c)[1]'); // nonexistent: y = 9 misses c
      kernel.define('L3 = Line(A, F)'); // depends on F → nonexistent
      kernel.define('P = Foot(L3, 1, 5)'); // depends on L3 → nonexistent
      expect(kernel.getObject('P').value).toBeNull();
      expect(kernel.canMoveAlong(kernel.getObject('P'))).toBe(false);
      expect(() => kernel.moveAttachedPoint('P', 1, 1)).toThrow(/no longer exists/i);
      // When the intersection appears, the chain comes back to life — and
      // the point can be moved along its (new) line again.
      kernel.movePoint('P9', 0, 1);
      expect(isLine(kernel.getObject('L3').value)).toBe(true);
      expect(kernel.canMoveAlong(kernel.getObject('P'))).toBe(true);
      kernel.moveAttachedPoint('P', 1, 1);
      const moved = asPoint(kernel.getObject('P').value);
      const line = kernel.getObject('L3').value as Line2;
      expect(line.a * moved.x + line.b * moved.y).toBeCloseTo(line.c);
    });

    it('replays the moved position through serialization', () => {
      kernel.define('P = Foot(L, 1, 5)');
      kernel.moveAttachedPoint('P', 3, 7);
      const reloaded = new Kernel();
      loadConstruction(reloaded, serializeConstruction(kernel));
      expect(asPoint(reloaded.getObject('P').value)).toEqual({ kind: 'point', x: 3, y: 0 });
      expect(reloaded.getObject('P').definition).toBe('P = Foot(L, 3, 7)');
    });
  });

  describe('sliders', () => {
    it('declares a slider: a number object with limits, free to move', () => {
      const r = kernel.define('r = Slider(45, 0, 180, 1)');
      expect(r.kind).toBe('number');
      expect(r.value).toBe(45);
      expect(r.slider).toEqual({ min: 0, max: 180, step: 1 });
      // A slider is free: no dependencies, so recomputation never
      // overwrites its value.
      expect(r.deps).toEqual([]);
      expect(kernel.isDependent(r)).toBe(false);
    });

    it('auto-labels a bare Slider declaration', () => {
      const s = kernel.define('Slider(0.5, -1, 1, 0.5)');
      expect(s.label).toBe('A'); // the capital pool, like other numbers
      expect(s.value).toBe(0.5);
      expect(s.slider).toEqual({ min: -1, max: 1, step: 0.5 });
    });

    it('rejects invalid declarations', () => {
      expect(() => kernel.define('r = Slider(45, 180, 0, 1)')).toThrow(/smaller than max/i);
      expect(() => kernel.define('r = Slider(45, 5, 5, 1)')).toThrow(/smaller than max/i);
      expect(() => kernel.define('r = Slider(45, 0, 10, 0)')).toThrow(/positive/i);
      expect(() => kernel.define('r = Slider(45, 0, 10, -1)')).toThrow(/positive/i);
      // Wrong arity fails loudly instead of becoming a plain number.
      expect(() => kernel.define('r = Slider(45, 0, 10)')).toThrow(/four arguments/i);
      expect(() => kernel.define('r = Slider(45, 0, 10, 1, 2)')).toThrow(/four arguments/i);
      // References are not literals — a slider must stay free.
      kernel.define('A = Point(1, 1)');
      expect(() => kernel.define('r = Slider(A, 0, 10, 1)')).toThrow(/four numbers/i);
      expect(() => kernel.define('r = Slider(2 * A, 0, 10, 1)')).toThrow(/four numbers/i);
    });

    it('clamps the start value into the limits', () => {
      expect(kernel.define('r = Slider(200, 0, 180, 1)').value).toBe(180);
      expect(kernel.define('s = Slider(-50, 0, 180, 1)').value).toBe(0);
    });

    it('sets the value: clamped to the limits, snapped to the step', () => {
      kernel.define('r = Slider(45, 0, 180, 1)');
      kernel.setSliderValue('r', 45.6);
      expect(kernel.getObject('r').value).toBe(46);
      kernel.setSliderValue('r', 45.4);
      expect(kernel.getObject('r').value).toBe(45);
      kernel.setSliderValue('r', 500); // above the max
      expect(kernel.getObject('r').value).toBe(180);
      kernel.setSliderValue('r', -50); // below the min
      expect(kernel.getObject('r').value).toBe(0);
      // Floating-point noise from the step arithmetic is cleaned.
      kernel.define('s = Slider(0, 0, 1, 0.1)');
      kernel.setSliderValue('s', 0.30000000000000004);
      expect(kernel.getObject('s').value).toBe(0.3);
      expect(() => kernel.setSliderValue('r', NaN)).toThrow(/finite/i);
    });

    it('drives constructions: the picture changes accordingly', () => {
      kernel.define('O = Point(0, 0)');
      kernel.define('r = Slider(2, 0.5, 10, 0.5)');
      kernel.define('c = Circle(O, r)');
      expect((kernel.getObject('c').value as Circle2).radius).toBe(2);
      kernel.setSliderValue('r', 5);
      expect((kernel.getObject('c').value as Circle2).radius).toBe(5);
      // Undo restores the slider — and with it the circle.
      kernel.undo();
      expect(kernel.getObject('r').value).toBe(2);
      expect((kernel.getObject('c').value as Circle2).radius).toBe(2);
    });

    it('refuses to set the value of a non-slider number', () => {
      kernel.define('x = 3');
      expect(() => kernel.setSliderValue('x', 5)).toThrow(/not a slider/i);
    });

    it('a drag is one undo step (transaction)', () => {
      kernel.define('r = Slider(0, 0, 10, 1)');
      kernel.beginTransaction();
      kernel.setSliderValue('r', 3);
      kernel.setSliderValue('r', 7);
      kernel.endTransaction();
      expect(kernel.getObject('r').value).toBe(7);
      kernel.undo();
      expect(kernel.getObject('r').value).toBe(0);
      kernel.redo();
      expect(kernel.getObject('r').value).toBe(7);
    });

    it('replays through serialization from the current value', () => {
      kernel.define('r = Slider(45, 0, 180, 0.5)');
      // The dragged value (snapped to the step) is what gets serialized.
      kernel.setSliderValue('r', 47.3);
      expect(kernel.getObject('r').value).toBe(47.5);
      const reloaded = new Kernel();
      loadConstruction(reloaded, serializeConstruction(kernel));
      expect(reloaded.getObject('r').value).toBe(47.5);
      expect(reloaded.getObject('r').slider).toEqual({ min: 0, max: 180, step: 0.5 });
      expect(reloaded.getObject('r').definition).toBe('r = Slider(47.5, 0, 180, 0.5)');
      // A typed start value off the step grid survives as declared.
      const typed = new Kernel();
      typed.define('s = Slider(47.3, 0, 180, 1)');
      expect(typed.getObject('s').value).toBe(47.3);
    });

    it('renames and hides like any other object', () => {
      kernel.define('r = Slider(45, 0, 180, 1)');
      kernel.rename('r', 'α');
      expect(kernel.getObject('α').slider).toEqual({ min: 0, max: 180, step: 1 });
      expect(kernel.getObject('α').definition).toBe('α = Slider(45, 0, 180, 1)');
      kernel.setHidden('α', true);
      expect(kernel.getObject('α').hidden).toBe(true);
      // A hidden slider keeps its value, and its dependents keep updating.
      kernel.define('y = 2 * α');
      kernel.setSliderValue('α', 3);
      expect(kernel.getObject('y').value).toBe(6);
    });

    it('update re-declares or removes the slider', () => {
      kernel.define('r = Slider(45, 0, 180, 1)');
      kernel.update('r', 'r = Slider(90, 0, 360, 5)');
      expect(kernel.getObject('r').value).toBe(90);
      expect(kernel.getObject('r').slider).toEqual({ min: 0, max: 360, step: 5 });
      kernel.update('r', 'r = 7');
      expect(kernel.getObject('r').slider).toBeUndefined();
      expect(kernel.getObject('r').value).toBe(7);
    });
  });

  describe('rotate', () => {
    beforeEach(() => {
      kernel.define('A = Point(1, 0)');
      kernel.define('O = Point(0, 0)');
    });

    it('rotates a point around a center, reactively', () => {
      kernel.define('R = Rotate(A, O, 90)');
      const r = asPoint(kernel.getObject('R').value);
      expect(r.x).toBeCloseTo(0);
      expect(r.y).toBeCloseTo(1);
      // Moving the point rotates the result around the center.
      kernel.movePoint('A', 0, 2);
      const moved = asPoint(kernel.getObject('R').value);
      expect(moved.x).toBeCloseTo(-2);
      expect(moved.y).toBeCloseTo(0);
    });

    it('is parametric: a slider behind the angle turns the point live', () => {
      kernel.define('α = Slider(0, 0, 360, 1)');
      kernel.define('R = Rotate(A, O, α)');
      expect(asPoint(kernel.getObject('R').value)).toEqual({ kind: 'point', x: 1, y: 0 });
      kernel.setSliderValue('α', 90);
      const p = asPoint(kernel.getObject('R').value);
      expect(p.x).toBeCloseTo(0);
      expect(p.y).toBeCloseTo(1);
      // The angle may be any expression over numbers and sliders.
      kernel.define('β = 2');
      kernel.define('R2 = Rotate(A, O, α * β)');
      kernel.setSliderValue('α', 45);
      const p2 = asPoint(kernel.getObject('R2').value);
      expect(p2.x).toBeCloseTo(0); // 45 * 2 = 90°
      expect(p2.y).toBeCloseTo(1);
    });

    it('rejects invalid definitions', () => {
      expect(() => kernel.define('R = Rotate(A, O)')).toThrow(/angle in degrees/i);
      expect(() => kernel.define('R = Rotate(A, O, x)')).toThrow(/undefined symbol/i);
      expect(() => kernel.define('Rotate = Point(1, 1)')).toThrow(/reserved/i);
    });
  });

  describe('bisector', () => {
    beforeEach(() => {
      kernel.define('A = Point(1, 0)');
      kernel.define('B = Point(0, 0)');
      kernel.define('C = Point(0, 1)');
    });

    it('defines the bisector line of the angle, reactively', () => {
      kernel.define('L = Bisector(A, B, C)');
      const line = kernel.getObject('L');
      expect(line.kind).toBe('line');
      expect([...line.deps].sort()).toEqual(['A', 'B', 'C']);
      // The bisector of the right angle ∠ABC (vertex B) is y = x: it
      // passes through B, contains (1, 1), and has a symmetric normal.
      const l = line.value as Line2;
      expect(l.a * 0 + l.b * 0).toBeCloseTo(l.c);
      expect(l.a + l.b).toBeCloseTo(0);
      expect(l.a * 1 + l.b * 1).toBeCloseTo(l.c);
      // Moving an arm swings the bisector: A at (-1, 0) makes the angle
      // between (-1, 0) and (0, 1) — its bisector is y = -x (normal (1, 1)).
      kernel.movePoint('A', -1, 0);
      const moved = kernel.getObject('L').value as Line2;
      expect(moved.a).toBeCloseTo(moved.b);
    });

    it('rejects invalid definitions', () => {
      expect(() => kernel.define('L = Bisector(A, B, B)')).toThrow(/vertex/i);
      kernel.define('D = Point(-1, 0)');
      expect(() => kernel.define('L2 = Bisector(D, B, A)')).toThrow(/collinear/i);
    });
  });

  describe('incenter / circumcenter', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('C = Point(0, 3)');
    });

    it('defines the triangle centers as reactive points', () => {
      kernel.define('I = Incenter(A, B, C)');
      kernel.define('O = Circumcenter(A, B, C)');
      const i = asPoint(kernel.getObject('I').value);
      const o = asPoint(kernel.getObject('O').value);
      expect(i.x).toBeCloseTo(1); // the 3-4-5 triangle's incenter
      expect(i.y).toBeCloseTo(1);
      expect(o.x).toBeCloseTo(2); // the hypotenuse's midpoint
      expect(o.y).toBeCloseTo(1.5);
      // Moving a vertex moves both centers.
      kernel.movePoint('B', 8, 0);
      const i2 = asPoint(kernel.getObject('I').value);
      const o2 = asPoint(kernel.getObject('O').value);
      expect(o2.x).toBeCloseTo(4); // new hypotenuse midpoint (B+C)/2
      expect(o2.y).toBeCloseTo(1.5);
      expect(i2.x).toBeCloseTo(i2.y); // symmetric legs → on y = x
    });

    it('rejects collinear vertices', () => {
      kernel.define('D = Point(2, 0)');
      expect(() => kernel.define('I2 = Incenter(A, D, B)')).toThrow(/collinear/i);
      expect(() => kernel.define('O2 = Circumcenter(A, D, B)')).toThrow(/collinear/i);
    });
  });

  describe('projection', () => {
    beforeEach(() => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('L = Line(A, B)');
      kernel.define('P = Point(1, 2)');
    });

    it('defines the perpendicular foot as a reactive point', () => {
      kernel.define('F = Projection(P, L)');
      const f = asPoint(kernel.getObject('F').value);
      expect(f.x).toBeCloseTo(1);
      expect(f.y).toBeCloseTo(0);
      // Moving the point moves the foot along the line.
      kernel.movePoint('P', 2, 5);
      const f2 = asPoint(kernel.getObject('F').value);
      expect(f2.x).toBeCloseTo(2);
      expect(f2.y).toBeCloseTo(0);
      // Moving the line's endpoint tilts the line: the foot leaves the
      // x-axis (the line through (0,0) and (4,4) is y = x, so the foot of
      // (2, 5) is (3.5, 3.5)).
      kernel.movePoint('B', 4, 4);
      const f3 = asPoint(kernel.getObject('F').value);
      expect(f3.x).toBeCloseTo(3.5);
      expect(f3.y).toBeCloseTo(3.5);
    });

    it('rejects invalid definitions', () => {
      kernel.define('C = Point(1, 1)');
      expect(() => kernel.define('F2 = Projection(P, C)')).toThrow(
        /line or segment and a point/i,
      );
    });
  });

  describe('queries and one-off evaluation', () => {
    it('looks objects up by label and id', () => {
      const a = kernel.define('A = Point(1, 2)');
      expect(kernel.getObject('A')).toBe(a);
      expect(kernel.getObject(a.id)).toBe(a);
      expect(() => kernel.getObject('nope')).toThrow(/unknown object/i);
    });

    it('evaluates one-off expressions against all objects', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(3, 4)');
      expect(kernel.evaluate('Distance(A, B)')).toBe(5);
      expect(kernel.evaluate('2 + 2')).toBe(4);
    });
  });

  describe('undo/redo/clear', () => {
    it('undoes and redoes define', () => {
      kernel.define('A = Point(1, 2)');
      expect(kernel.canUndo()).toBe(true);
      kernel.undo();
      expect(kernel.listObjects()).toHaveLength(0);
      expect(kernel.hasObject('A')).toBe(false);
      expect(kernel.canRedo()).toBe(true);
      kernel.redo();
      expect(kernel.hasObject('A')).toBe(true);
      expect(asPoint(kernel.getObject('A').value)).toEqual({ kind: 'point', x: 1, y: 2 });
    });

    it('undoes movePoint together with downstream recomputations', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('M = Midpoint(A, B)');
      kernel.movePoint('A', 2, 0);
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 3, y: 0 });
      kernel.undo();
      expect(asPoint(kernel.getObject('A').value)).toEqual({ kind: 'point', x: 0, y: 0 });
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 2, y: 0 });
      kernel.redo();
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 3, y: 0 });
    });

    it('undoes update', () => {
      kernel.define('f(x) = x^2');
      kernel.update('f', 'f(x) = x^3');
      expect(kernel.evalFunction('f', 2)).toBe(8);
      kernel.undo();
      expect(kernel.evalFunction('f', 2)).toBe(4);
    });

    it('undoes removeObject, restoring cascade-deleted dependents', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('M = Midpoint(A, B)');
      kernel.removeObject('A');
      expect(kernel.listObjects()).toHaveLength(1); // only B survives
      kernel.undo();
      expect(kernel.listObjects()).toHaveLength(3);
      expect(asPoint(kernel.getObject('M').value)).toEqual({ kind: 'point', x: 2, y: 0 });
    });

    it('restores graph edges intact (dependents still recompute)', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('L = Line(A, B)');
      const lId = kernel.getObject('L').id;
      kernel.removeObject('L');
      kernel.undo();
      expect(kernel.getObject('L').id).toBe(lId);
      kernel.movePoint('A', 1, 1);
      const l = kernel.getObject('L').value as Line2;
      expect(l.a * 1 + l.b * 1).toBeCloseTo(l.c); // L passes through the moved A
    });

    it('groups a transaction into a single undo step', () => {
      kernel.define('A = Point(0, 0)');
      kernel.beginTransaction();
      kernel.movePoint('A', 1, 0);
      kernel.movePoint('A', 2, 0);
      kernel.movePoint('A', 3, 0);
      kernel.endTransaction();
      kernel.undo();
      expect(asPoint(kernel.getObject('A').value)).toEqual({ kind: 'point', x: 0, y: 0 });
    });

    it('transactions without changes add no undo step', () => {
      kernel.beginTransaction();
      kernel.endTransaction();
      expect(kernel.canUndo()).toBe(false);
    });

    it('clear removes everything and is undoable', () => {
      kernel.define('A = Point(1, 2)');
      kernel.define('B = Point(3, 4)');
      kernel.clear();
      expect(kernel.listObjects()).toHaveLength(0);
      expect(kernel.canUndo()).toBe(true);
      kernel.undo();
      expect(kernel.listObjects()).toHaveLength(2);
      kernel.redo();
      expect(kernel.listObjects()).toHaveLength(0);
    });

    it('clear on an empty kernel is a no-op', () => {
      kernel.clear();
      expect(kernel.canUndo()).toBe(false);
    });

    it('a new mutation invalidates the redo stack', () => {
      kernel.define('A = Point(1, 2)');
      kernel.undo();
      expect(kernel.canRedo()).toBe(true);
      kernel.define('B = Point(0, 0)');
      expect(kernel.canRedo()).toBe(false);
    });
  });

  describe('CAS commands', () => {
    beforeEach(() => {
      kernel.define('f(x) = x^3 - 2*x');
    });

    it('differentiates a function', () => {
      kernel.define('g(x) = Derivative(f)');
      expect(kernel.getObject('g').kind).toBe('function');
      // f'(x) = 3x² - 2 → f'(2) = 10
      expect(kernel.evalFunction('g', 2)).toBe(10);
    });

    it('integrates a function (no constant of integration)', () => {
      kernel.define('h(x) = Integral(f)');
      // F(x) = x⁴/4 - x² → F(2) = 4 - 4 = 0
      expect(kernel.evalFunction('h', 2)).toBe(0);
    });

    it('simplifies, expands and factors literal expressions', () => {
      kernel.define('s(x) = Simplify((x^2 + x)/x)');
      expect(kernel.evalFunction('s', 3)).toBe(4);
      kernel.define('e(x) = Expand((x + 1) * (x + 1))');
      expect(kernel.evalFunction('e', 2)).toBe(9);
      kernel.define('fa(x) = Factor(x^2 - 1)');
      expect(kernel.evalFunction('fa', 3)).toBe(8);
    });

    it('differentiates literal expressions; constant object terms drop out', () => {
      kernel.define('A = Point(2, 0)');
      kernel.define('g(x) = Derivative(x^2 + A.x)');
      // d/dx (x² + 2) = 2x → 6 at x = 3
      expect(kernel.evalFunction('g', 3)).toBe(6);
    });

    it('keeps CAS results reactive to moved points (placeholders)', () => {
      kernel.define('A = Point(2, 0)');
      kernel.define('g(x) = Derivative(A.x * x^2)');
      // g(x) = 2·A.x·x → at x = 3, A.x = 2 → 12
      expect(kernel.evalFunction('g', 3)).toBe(12);
      kernel.movePoint('A', 5, 0);
      // 2·5·3 = 30 — no re-derivation needed, placeholders resolve lazily
      expect(kernel.evalFunction('g', 3)).toBe(30);
    });

    it('re-derives when the target function is updated', () => {
      kernel.define('g(x) = Derivative(f)');
      expect(kernel.evalFunction('g', 2)).toBe(10);
      kernel.update('f', 'f(x) = x^2');
      // g'(x) = 2x → 4
      expect(kernel.evalFunction('g', 2)).toBe(4);
    });

    it('re-derives chains (CAS of CAS)', () => {
      kernel.define('g(x) = Derivative(f)');
      kernel.define('h(x) = Derivative(g)');
      // f''(x) = 6x → 12 at x = 2
      expect(kernel.evalFunction('h', 2)).toBe(12);
      kernel.update('f', 'f(x) = x^4');
      // f''(x) = 12x² → 48 at x = 2
      expect(kernel.evalFunction('h', 2)).toBe(48);
    });

    it('cascade-deletes CAS dependents', () => {
      kernel.define('g(x) = Derivative(f)');
      kernel.removeObject('f');
      expect(kernel.hasObject('g')).toBe(false);
    });

    it('supports bare assignments (variable inherited from the target)', () => {
      kernel.define('d = Derivative(f)');
      expect(kernel.getObject('d').kind).toBe('function');
      expect(kernel.evalFunction('d', 2)).toBe(10);
    });

    it('rejects misplaced CAS commands', () => {
      expect(() => kernel.define('g(x) = Derivative(f) + 1')).toThrow(/whole definition/i);
    });

    it('rejects nested CAS commands', () => {
      expect(() => kernel.define('g(x) = Derivative(Integral(f))')).toThrow(/nested/i);
    });

    it('rejects function references inside CAS expressions', () => {
      expect(() => kernel.define('g(x) = Derivative(f + x)')).toThrow(/function/i);
    });

    it('rejects bare point references in CAS expressions', () => {
      kernel.define('A = Point(1, 2)');
      expect(() => kernel.define('g(x) = Derivative(A + x)')).toThrow(/coordinate/i);
    });

    it('rejects invalid point coordinates in CAS expressions', () => {
      kernel.define('A = Point(1, 2)');
      expect(() => kernel.define('g(x) = Derivative(A.z + x)')).toThrow(/coordinate/i);
    });
  });

  describe('degenerate geometry while moving', () => {
    it('makes the object nonexistent until the geometry recovers', () => {
      for (const d of ['A = Point(0, 0)', 'B = Point(4, 0)', 'C = Point(1, 3)']) kernel.define(d);
      for (const d of ['c = Circle(A, B, C)', 'q = Area(c)', 'N = Midpoint(B, C)']) kernel.define(d);
      let notified = 0;
      kernel.subscribe(() => notified++);
      kernel.movePoint('C', 2, 0);
      expect(notified).toBe(1);
      expect(kernel.getObject('c').value).toBeNull();
      expect(kernel.getObject('q').value).toBeNull();
      expect(asPoint(kernel.getObject('N').value)).toEqual({ kind: 'point', x: 3, y: 0 });
      kernel.movePoint('C', 2, 2);
      expect(kernel.getObject('q').value).toBeCloseTo(4 * Math.PI);
    });

    it('still rejects typing a degenerate definition', () => {
      kernel.define('A = Point(1, 1)');
      expect(() => kernel.define('Line(A, A)')).toThrow(/distinct/);
    });

    it('rolls back a redefinition that a dependent cannot follow', () => {
      for (const d of ['A = Point(0, 0)', 'B = Point(4, 0)', 'C = Point(1, 3)', 'l = Line(A, B)', 'M = Midpoint(A, C)'])
        kernel.define(d);
      kernel.undo();
      kernel.undo();
      const before = JSON.stringify(kernel.listObjects());
      kernel.define('M = Midpoint(A, C)');
      kernel.undo();
      expect(JSON.stringify(kernel.listObjects())).toBe(before);
      kernel.define('M = Midpoint(A, C)');
      const state = JSON.stringify(kernel.listObjects());
      expect(() => kernel.update('C', 'C = Line(A, B)')).toThrow(/"M" depends on this object/);
      expect(JSON.stringify(kernel.listObjects())).toBe(state);
      kernel.undo(); // undoes the definition of M, not the failed update
      expect(kernel.hasObject('M')).toBe(false);
      expect(kernel.hasObject('C')).toBe(true);
    });
  });

  describe('renaming and property names', () => {
    it('does not touch the coordinates of a point when renaming an object x', () => {
      for (const d of ['A = Point(2, 3)', 'x = 5', 's = A.x + x', 'f(t) = Derivative(A.x * t + x * t)'])
        kernel.define(d);
      kernel.rename('x', 'k');
      expect(kernel.getObject('s').rhs).toBe('A.x + k');
      kernel.movePoint('A', 1, 1);
      expect(kernel.getObject('s').value).toBe(6);
      expect(kernel.evalFunction('f', 0)).toBe(6);
    });

    it('refuses a name that already means something else in a definition', () => {
      for (const d of ['a = 2', 'f(x) = a * x', 'y = e + 1']) kernel.define(d);
      expect(() => kernel.rename('a', 'x')).toThrow(/already has a meaning/);
      expect(() => kernel.rename('a', 'e')).toThrow(/already has a meaning/);
      expect(kernel.rename('a', 'b').label).toBe('b');
    });
  });

  describe('intersection points keep their identity', () => {
    beforeEach(() => {
      for (const d of ['O = Point(0, 0)', 'R = Point(2, 0)', 'c = Circle(O, R)']) kernel.define(d);
    });

    it('while a line moves all the way around the circle', () => {
      for (const d of ['A = Point(-3, 1)', 'B = Point(3, 1)', 'l = Line(A, B)', 'P = Intersection(l, c)[1]'])
        kernel.define(d);
      let previous = asPoint(kernel.getObject('P').value);
      expect(previous.x).toBeLessThan(0); // first in the direction from A to B
      for (let degrees = 0; degrees <= 720; degrees++) {
        const t = (degrees * Math.PI) / 180;
        kernel.movePoint('A', -3 * Math.cos(t), -3 * Math.sin(t));
        kernel.movePoint('B', 3 * Math.cos(t), 3 * Math.sin(t));
        const p = asPoint(kernel.getObject('P').value);
        if (degrees > 0) expect(Math.hypot(p.x - previous.x, p.y - previous.y)).toBeLessThan(0.1);
        previous = p;
      }
    });

    it('while one circle travels around the other', () => {
      for (const d of ['C = Point(3, 0)', 'd = Circle(C, 2)', 'P = Intersection(c, d)[1]'])
        kernel.define(d);
      let previous = asPoint(kernel.getObject('P').value);
      for (let degrees = 1; degrees <= 360; degrees++) {
        const t = (degrees * Math.PI) / 180;
        kernel.movePoint('C', 3 * Math.cos(t), 3 * Math.sin(t));
        const p = asPoint(kernel.getObject('P').value);
        expect(Math.hypot(p.x - previous.x, p.y - previous.y)).toBeLessThan(0.1);
        previous = p;
      }
    });

    it('while a segment gets too short for one of them', () => {
      for (const d of ['A = Point(-3, 1)', 'B = Point(3, 1)', 's = Segment(A, B)', 'P = Intersection(s, c)'])
        kernel.define(d);
      const other = kernel.listObjects().at(-1)!.label;
      kernel.movePoint('A', 0, 1);
      expect(kernel.getObject('P').value).toBeNull();
      expect(asPoint(kernel.getObject(other).value).x).toBeCloseTo(Math.sqrt(3));
    });
  });
});

describe('line styles', () => {
  const setup = () => {
    const k = new Kernel();
    for (const d of ['A = Point(0, 0)', 'B = Point(2, 0)', 's = Segment(A, B)']) k.define(d);
    return k;
  };

  it('sets type and color independently, and drops the defaults', () => {
    const k = setup();
    k.setLineStyle('s', { dash: 'dashed' });
    k.setLineStyle('s', { color: 'red' });
    expect(k.getObject('s').lineStyle).toEqual({ dash: 'dashed', color: 'red' });
    k.setLineStyle('s', { dash: 'solid' });
    expect(k.getObject('s').lineStyle).toEqual({ color: 'red' });
    k.setLineStyle('s', { color: 'black' });
    expect(k.getObject('s').lineStyle).toBeUndefined();
  });

  it('sets the width, alone or with the rest', () => {
    const k = setup();
    k.setLineStyle('s', { width: 'thick' });
    k.setLineStyle('s', { color: 'red' });
    expect(k.getObject('s').lineStyle).toEqual({ width: 'thick', color: 'red' });
    k.setLineStyle('s', { width: 'normal', color: 'black' });
    expect(k.getObject('s').lineStyle).toBeUndefined();
    expect(() => k.setLineStyle('s', { width: 'fat' as 'thin' })).toThrow(/Unknown line width/);
  });

  it('has gray as the default color of circles', () => {
    const k = new Kernel();
    k.define('c = Circle(Point(0, 0), 1)');
    k.setLineStyle('c', { color: 'black' });
    expect(k.getObject('c').lineStyle).toEqual({ color: 'black' });
    k.setLineStyle('c', { color: 'gray' });
    expect(k.getObject('c').lineStyle).toBeUndefined();
  });

  it('undoes one step per change, and none for a change to the same', () => {
    const k = setup();
    k.setLineStyle('s', { color: 'red' });
    k.setLineStyle('s', { color: 'red' });
    k.undo();
    expect(k.getObject('s').lineStyle).toBeUndefined();
    k.redo();
    expect(k.getObject('s').lineStyle).toEqual({ color: 'red' });
  });

  it('refuses points and unknown names', () => {
    const k = setup();
    expect(() => k.setLineStyle('A', { color: 'red' })).toThrow(/no line style/);
    expect(() => k.setLineStyle('s', { color: 'red]\\input{x}' as 'red' })).toThrow(/Unknown/);
  });

  it('survives redefinition and renaming, unless the object stops being a line', () => {
    const k = setup();
    k.setLineStyle('s', { dash: 'dotted' });
    k.rename('s', 't');
    k.update('t', 't = Line(A, B)');
    expect(k.getObject('t').lineStyle).toEqual({ dash: 'dotted' });
    k.update('t', 't = Midpoint(A, B)');
    expect(k.getObject('t').lineStyle).toBeUndefined();
  });
});

describe('angle styles', () => {
  const setup = () => {
    const k = new Kernel();
    for (const d of ['A = Point(1, 0)', 'B = Point(0, 0)', 'C = Point(1, 1)', 'α = Angle(A, B, C)']) k.define(d);
    return k;
  };

  it('sets label and mark independently, undoably, and drops the defaults', () => {
    const k = setup();
    k.setAngleStyle('α', { label: 'none' });
    k.setAngleStyle('α', { mark: 'double-tick' });
    expect(k.getObject('α').angleStyle).toEqual({ label: 'none', mark: 'double-tick' });
    k.undo();
    expect(k.getObject('α').angleStyle).toEqual({ label: 'none' });
    k.setAngleStyle('α', { radius: 56.4 });
    expect(k.getObject('α').angleStyle).toEqual({ label: 'none', radius: 56 });
    k.setAngleStyle('α', { radius: 1e9 });
    expect(k.getObject('α').angleStyle?.radius).toBe(ANGLE_RADIUS.max);
    k.setAngleStyle('α', { radius: ANGLE_RADIUS.default });
    k.setAngleStyle('α', { label: 'auto' });
    expect(k.getObject('α').angleStyle).toBeUndefined();
  });

  it('is for measured angles only, which can also have a color and a width', () => {
    const k = setup();
    k.define('d = Distance(A, B)');
    expect(() => k.setAngleStyle('d', { label: 'none' })).toThrow(/not a measured angle/);
    expect(() => k.setLineStyle('d', { color: 'red' })).toThrow(/no line style/);
    expect(() => k.setAngleStyle('α', { mark: 'x' as 'tick' })).toThrow(/Unknown angle mark/);
    expect(() => k.setAngleStyle('α', { radius: NaN })).toThrow(/finite/);
    k.setLineStyle('α', { color: 'red' });
    k.setAngleStyle('α', { mark: 'tick' });
    k.update('α', 'α = Angle(C, B, A)');
    expect(k.getObject('α')).toMatchObject({ lineStyle: { color: 'red' }, angleStyle: { mark: 'tick' } });
    k.update('α', 'α = Distance(A, B)');
    expect(k.getObject('α').lineStyle).toBeUndefined();
    expect(k.getObject('α').angleStyle).toBeUndefined();
  });
});

it('shows an angle under any text, the same one on several if need be', () => {
  const k = new Kernel();
  for (const d of ['A = Point(1, 0)', 'B = Point(0, 0)', 'C = Point(0, 1)', 'a = Angle(A, B, C)', 'b = Angle(C, B, A)']) k.define(d);
  for (const label of ['a', 'b']) k.setAngleStyle(label, { text: '2α' });
  expect(k.getObject('b').angleStyle).toEqual({ label: 'text', text: '2α' });
  k.setAngleStyle('b', { mark: 'arc' });
  expect(k.getObject('b').angleStyle).toEqual({ label: 'text', text: '2α', mark: 'arc' });
  // Another label, or nothing to show, drops the text.
  k.setAngleStyle('a', { label: 'value' });
  expect(k.getObject('a').angleStyle).toEqual({ label: 'value' });
  k.setAngleStyle('b', { text: '  ' });
  expect(k.getObject('b').angleStyle).toEqual({ mark: 'arc' });
  k.undo();
  expect(k.getObject('b').angleStyle?.text).toBe('2α');
});

describe('homothety', () => {
  it('scales a point from a center, reactively', () => {
    const k = new Kernel();
    for (const d of ['A = Point(3, 1)', 'O = Point(1, 1)', 'λ = Slider(2, -5, 5, 0.5)', 'B = Homothety(A, O, λ)', 'C = Homothety(A, O, |OB| / 2 - 1/2)']) k.define(d);
    const at = (label: string) => k.getObject(label).value;
    expect(at('B')).toMatchObject({ x: 5, y: 1 });
    expect(at('C')).toMatchObject({ x: 4, y: 1 });
    k.setSliderValue('λ', -1);
    expect(at('B')).toMatchObject({ x: -1, y: 1 });
    k.setSliderValue('λ', 0);
    expect(at('B')).toMatchObject({ x: 1, y: 1 });
    k.setSliderValue('λ', 2);
    k.movePoint('O', 0, 0);
    expect(at('B')).toMatchObject({ x: 6, y: 2 });
  });

  it('needs two points and a finite ratio', () => {
    const k = new Kernel();
    for (const d of ['A = Point(3, 1)', 'O = Point(1, 1)']) k.define(d);
    expect(() => k.define('B = Homothety(A, O)')).toThrow(/ratio/);
    expect(() => k.define('B = Homothety(A, 2, O)')).toThrow(/expected a point/i);
    expect(() => k.define('B = Homothety(A, O, 1/0)')).toThrow(/ratio/);
  });
});
