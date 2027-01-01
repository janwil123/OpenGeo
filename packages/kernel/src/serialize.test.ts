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
import { loadConstruction, parseConstruction, serializeConstruction } from './serialize.js';
import type { Circle2, GeoObject, Line2, Point2 } from './types.js';

function asPoint(value: unknown): Point2 {
  const p = value as Point2;
  expect(p.kind).toBe('point');
  return p;
}

/** Compare two kernels' objects by label/kind/definition/value.
 * Free points are compared by value only: the serializer writes their
 * current coordinates, so the reloaded definition may differ from the
 * (stale) definition string of a moved point. */
function expectSameConstruction(a: Kernel, b: Kernel): void {
  const listA = a.listObjects();
  const listB = b.listObjects();
  expect(listB.map((o) => o.label)).toEqual(listA.map((o) => o.label));
  for (const [i, object] of listA.entries()) {
    const other = listB[i];
    expect(other.kind).toBe(object.kind);
    expect(other.value).toEqual(object.value);
    const isFreePoint = object.kind === 'point' && object.deps.length === 0;
    if (!isFreePoint) {
      expect(other.definition).toBe(object.definition);
    }
  }
}

describe('serialize / load', () => {
  let kernel: Kernel;

  beforeEach(() => {
    kernel = new Kernel();
  });

  describe('serializeConstruction', () => {
    it('writes one definition per line behind a comment header', () => {
      kernel.define('A = Point(1, 2)');
      kernel.define('B = Point(4, 6)');
      kernel.define('L = Line(A, B)');
      kernel.define('M = Midpoint(A, B)');

      const text = serializeConstruction(kernel);
      const lines = text.split('\n');
      expect(lines[0]).toBe('# OpenGeo — construction file');
      expect(lines).toContain('A = Point(1, 2)');
      expect(lines).toContain('L = Line(A, B)');
      expect(lines).toContain('M = Midpoint(A, B)');
      // The file round-trips through the parser.
      expect(parseConstruction(text)).toEqual([
        'A = Point(1, 2)',
        'B = Point(4, 6)',
        'L = Line(A, B)',
        'M = Midpoint(A, B)',
      ]);
    });

    it('serializes free points from their current coordinates (after moving)', () => {
      kernel.define('A = Point(0, 0)');
      kernel.movePoint('A', 5.25, -3);
      const text = serializeConstruction(kernel);
      expect(parseConstruction(text)).toContain('A = Point(5.25, -3)');
    });

    it('keeps dependent points as their construction commands', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('M = Midpoint(A, B)');
      kernel.movePoint('A', 2, 6); // M recomputes, but stays a midpoint
      const text = serializeConstruction(kernel);
      expect(parseConstruction(text)).toContain('M = Midpoint(A, B)');
      // The free point uses the moved coordinates, not the stale definition.
      expect(parseConstruction(text)).toContain('A = Point(2, 6)');
    });

    it('preserves auto-labeled bare expressions', () => {
      kernel.define('A = Point(0, 0)');
      const bare = kernel.define('Point(3, 4)'); // auto label B
      expect(bare.label).toBe('B');
      const text = serializeConstruction(kernel);
      expect(parseConstruction(text)).toContain('B = Point(3, 4)');
    });

    it('writes a # labelOffset directive for dragged labels', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.setLabelOffset('A', { dx: 12, dy: -8 });
      const text = serializeConstruction(kernel);
      expect(text).toContain('# labelOffset A 12 -8');
      // The directive is a comment line, not a definition.
      expect(parseConstruction(text)).toEqual(['A = Point(0, 0)', 'B = Point(4, 0)']);
    });

    it('writes a # hidden directive for hidden objects', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.setHidden('A', true);
      const text = serializeConstruction(kernel);
      expect(text).toContain('# hidden A');
      // The directive is a comment line, not a definition.
      expect(parseConstruction(text)).toEqual(['A = Point(0, 0)', 'B = Point(4, 0)']);
    });
  });

  describe('parseConstruction', () => {
    it('skips blank lines and # comments, handles CRLF', () => {
      const text = [
        '# a comment',
        '',
        'A = Point(1, 2)',
        '   ',
        '#another',
        'B = Point(3, 4)',
        '',
      ].join('\r\n');
      expect(parseConstruction(text)).toEqual(['A = Point(1, 2)', 'B = Point(3, 4)']);
    });
  });

  describe('loadConstruction', () => {
    it('applies # hidden directives', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.setHidden('A', true);
      const loaded = new Kernel();
      loadConstruction(loaded, serializeConstruction(kernel));
      expect(loaded.getObject('A').hidden).toBe(true);
      expect(loaded.getObject('B').hidden).toBeUndefined();
    });

    it('rejects a # hidden directive for an unknown label', () => {
      expect(() => loadConstruction(new Kernel(), '# hidden GHOST\n')).toThrow(
        /unknown object/i,
      );
    });

    it('round-trips formula boxes with their anchors', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(3, 4)');
      const box = kernel.defineText('|AB|', { x: 1.5, y: -2.25 });
      const text = serializeConstruction(kernel);
      expect(text).toContain(`# textAnchor ${box.label} 1.5 -2.25`);
      const loaded = new Kernel();
      const count = loadConstruction(loaded, text);
      expect(count).toBe(3);
      const loadedBox = loaded.listObjects().find((o) => o.textAnchor);
      expect(loadedBox?.label).toBe(box.label);
      expect(loadedBox?.value).toBeCloseTo(5);
      expect(loadedBox?.textAnchor).toEqual({ x: 1.5, y: -2.25 });
      expect(loadedBox?.definition).toBe(`${box.label} = |AB|`);
    });

    it('rejects a # textAnchor directive for a non-number object', () => {
      expect(() =>
        loadConstruction(new Kernel(), 'A = Point(1, 2)\n# textAnchor A 1 2\n'),
      ).toThrow(/number object/i);
    });

    it('round-trips a mixed construction into a fresh kernel', () => {
      kernel.define('A = Point(-3, 2)');
      kernel.define('B = Point(3, 4)');
      kernel.define('L = Line(A, B)');
      kernel.define('M = Midpoint(A, B)');
      kernel.define('c = Circle(A, 5)');
      kernel.define('s = Segment(A, B)');
      kernel.define('r = 2.5');
      kernel.define('f(x) = x^2 + A.x');
      kernel.define('g(x) = Derivative(f)');
      kernel.define('D = Distance(A, B)');
      kernel.movePoint('A', 1, 1);

      const text = serializeConstruction(kernel);
      const loaded = new Kernel();
      const count = loadConstruction(loaded, text);
      expect(count).toBe(10);
      expectSameConstruction(kernel, loaded);

      // The loaded construction is fully reactive.
      loaded.movePoint('B', 0, 0);
      expect(asPoint(loaded.getObject('M').value)).toEqual({ kind: 'point', x: 0.5, y: 0.5 });
    });

    it('replaces the existing contents', () => {
      kernel.define('old = Point(9, 9)');
      loadConstruction(kernel, 'A = Point(1, 2)\nB = Point(3, 4)');
      expect(kernel.hasObject('old')).toBe(false);
      expect(kernel.listObjects().map((o) => o.label)).toEqual(['A', 'B']);
    });

    it('is atomic: an invalid line leaves the target untouched', () => {
      kernel.define('A = Point(1, 2)');
      const before = serializeConstruction(kernel);
      expect(() =>
        loadConstruction(kernel, 'B = Point(0, 0)\nnot valid math !!\nL = Line(A, B)'),
      ).toThrow();
      expect(serializeConstruction(kernel)).toBe(before);
      expect(kernel.hasObject('B')).toBe(false);
    });

    it('is a single undo step', () => {
      kernel.define('A = Point(1, 2)');
      loadConstruction(kernel, 'A = Point(1, 2)\nB = Point(0, 0)\nC = Midpoint(A, B)');
      expect(kernel.listObjects().map((o) => o.label)).toEqual(['A', 'B', 'C']);
      kernel.undo();
      expect(kernel.listObjects().map((o) => o.label)).toEqual(['A']);
      kernel.redo();
      expect(kernel.listObjects().map((o) => o.label)).toEqual(['A', 'B', 'C']);
    });

    it('rejects files with invalid definitions', () => {
      expect(() => loadConstruction(kernel, 'A = Point(1, 2)\nB = Point(A, A)')).toThrow();
      expect(() => loadConstruction(kernel, 'L = Line(A, B)\nA = Point(1, 2)\nB = Point(3, 4)')).toThrow(
        /undefined symbol/i,
      );
      expect(kernel.listObjects()).toHaveLength(0);
    });

    it('loads an empty file as an empty construction', () => {
      kernel.define('A = Point(1, 2)');
      expect(loadConstruction(kernel, '# nothing here\n\n')).toBe(0);
      expect(kernel.listObjects()).toHaveLength(0);
    });

    it('round-trips label offsets', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('s = Segment(A, B)');
      kernel.define('len = Distance(s)');
      kernel.setLabelOffset('A', { dx: 12.5, dy: -8 });
      kernel.setLabelOffset('len', { dx: -20, dy: 30 });

      const loaded = new Kernel();
      loadConstruction(loaded, serializeConstruction(kernel));
      expectSameConstruction(kernel, loaded);
      expect(loaded.getObject('A').labelOffset).toEqual({ dx: 12.5, dy: -8 });
      expect(loaded.getObject('len').labelOffset).toEqual({ dx: -20, dy: 30 });
      expect(loaded.getObject('B').labelOffset).toBeUndefined();
    });

    it('round-trips label offsets for Greek-labelled objects', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(4, 0)');
      kernel.define('C = Point(4, 4)');
      kernel.define('Angle(A, B, C)'); // auto-label α
      kernel.setLabelOffset('α', { dx: 14, dy: -6 });

      const text = serializeConstruction(kernel);
      expect(text).toContain('# labelOffset α 14 -6');
      const loaded = new Kernel();
      loadConstruction(loaded, text);
      expect(loaded.getObject('α').labelOffset).toEqual({ dx: 14, dy: -6 });
    });

    it('rejects label offsets for unknown labels (atomically)', () => {
      kernel.define('A = Point(1, 2)');
      const before = serializeConstruction(kernel);
      expect(() =>
        loadConstruction(kernel, 'A = Point(1, 2)\n# labelOffset ghost 5 5'),
      ).toThrow(/ghost/i);
      expect(serializeConstruction(kernel)).toBe(before);
    });
  });

  describe('geometry survives the round trip', () => {
    it('recomputes identical values (line, circle, intersection)', () => {
      kernel.define('A = Point(0, 0)');
      kernel.define('B = Point(6, 0)');
      kernel.define('L1 = Line(A, B)');
      kernel.define('L2 = Perpendicular(L1, A)'); // vertical line through A
      kernel.define('c = Circle(B, 3)');
      kernel.define('I = Intersection(L1, L2)');

      const loaded = new Kernel();
      loadConstruction(loaded, serializeConstruction(kernel));

      const line = loaded.getObject('L1').value as Line2;
      expect(line.a * 0 + line.b * 0).toBeCloseTo(line.c); // passes through origin
      const circle = loaded.getObject('c').value as Circle2;
      expect(circle.radius).toBe(3);
      expect(asPoint(loaded.getObject('I').value)).toEqual({ kind: 'point', x: 0, y: 0 });
    });
  });

  it('rejects a file that hides a carriage return in a definition', () => {
    kernel.define('A = Point(1, 2)');
    const file = 'x = 1 # hi\r\\input{evil}\n';
    expect(() => loadConstruction(kernel, file)).toThrow('control character');
    expect(kernel.hasObject('A')).toBe(true); // the target is untouched
  });

  describe('constructions that used to be saved in a form that did not load', () => {
    const build = (...definitions: string[]) => definitions.forEach((d) => kernel.define(d));
    const reload = (): Kernel => {
      const loaded = new Kernel();
      loadConstruction(loaded, serializeConstruction(kernel));
      // (A free point is saved with its current coordinates.)
      const isFree = (o: GeoObject) => o.kind === 'point' && o.deps.length === 0;
      const state = (k: Kernel) =>
        Object.fromEntries(
          k.listObjects().map((o) => [o.label, [o.kind, o.value, isFree(o) ? null : o.rhs]]),
        );
      expect(state(loaded)).toEqual(state(kernel));
      return loaded;
    };

    it('a renamed point in pipe notation', () => {
      build('A = Point(0, 0)', 'B = Point(3, 4)', 'd = |AB|', 'x = 2 * |AB| + A.x');
      kernel.rename('A', 'P');
      expect(kernel.getObject('d').definition).toBe('d = |PB|');
      kernel.rename('P', 'P1');
      expect(kernel.getObject('x').definition).toBe('x = 2 * Distance(P1, B) + P1.x');
      reload().movePoint('P1', 3, 0);
    });

    it('a segment renamed to two capitals, which pipes would read as two points', () => {
      build('A = Point(0, 0)', 'B = Point(3, 4)', 's = Segment(A, B)', 'd = |s|');
      kernel.rename('s', 'AB');
      expect(kernel.getObject('d').definition).toBe('d = Distance(AB)');
      reload();
    });

    it('auto-labelled objects after a rename or a deletion', () => {
      build('A = Point(0, 0)', 'B = Point(3, 4)', 'C = Point(5, 0)', 'Line(A, B)', 'Line(B, C)');
      build('Foot(b, 1, 1)');
      kernel.removeObject('a');
      reload();
      kernel.rename('b', 'L');
      reload();
    });

    it('an object redefined in terms of a newer one', () => {
      build('A = Point(0, 0)', 'M = Point(2, 2)', 'N = Midpoint(A, M)', 'C = Point(5, 1)');
      kernel.update('M', 'M = Midpoint(A, C)');
      reload();
    });

    it('expressions over a missing intersection', () => {
      build('A = Point(0, 0)', 'B = Point(1, 0)', 'C = Point(0, 1)', 'D = Point(1, 2)');
      build('s = Line(A, B)', 't = Line(C, D)', 'X = Intersection(s, t)');
      build('y = X.x + 1', 'R = Rotate(X, A, 90)', 'f(x) = X.x * x');
      kernel.movePoint('D', 1, 1);
      const loaded = reload();
      loaded.movePoint('D', 1, 2);
      expect(loaded.getObject('y').value).toBe(0);
    });

    it('degenerate geometry', () => {
      build('A = Point(0, 0)', 'B = Point(4, 0)', 'C = Point(1, 3)');
      build('c = Circle(A, B, C)', 'q = Area(c) / 2', 'l = Line(A, C)', 'r = sqrt(C.y)');
      kernel.movePoint('C', 0, 0);
      const loaded = reload();
      expect(loaded.getObject('l').value).toBeNull();
      loaded.movePoint('C', 1, -3);
      expect(loaded.getObject('q').value).toBeCloseTo((Math.PI * 5) / 2);
      expect(loaded.getObject('r').value).toBeNull(); // the root of −3
    });

    it('still rejects a definition with wrong arguments', () => {
      expect(() =>
        loadConstruction(kernel, 'A = Point(1, 2)\nB = Point(3, 4)\nl = Line(A, B)\nm = Line(A, l)'),
      ).toThrow(/expected a point/);
    });
  });

  describe('files from before `# format 2`', () => {
    // The points of an intersection were numbered by angle on the circle.
    const objects = ['O = Point(0, 0)', 'R = Point(2, 0)', 'c = Circle(O, R)'];
    const load = (...lines: string[]): Kernel => {
      const loaded = new Kernel();
      loadConstruction(loaded, [...objects, ...lines].join('\n'));
      return loaded;
    };

    it('keeps every point where it was', () => {
      const line = ['A = Point(-3, 0)', 'B = Point(3, 0)', 'l = Line(A, B)'];
      const loaded = load(...line, 'P = Intersection(l, c)[1]', 'Q = Intersection(l, c)[2]');
      expect(asPoint(loaded.getObject('P').value).x).toBeCloseTo(2);
      expect(asPoint(loaded.getObject('Q').value).x).toBeCloseTo(-2);
      expect(loaded.getObject('P').definition).toBe('P = Intersection(l, c)[2]');
      const text = serializeConstruction(loaded);
      const again = new Kernel();
      loadConstruction(again, text);
      expect(serializeConstruction(again)).toBe(text);
    });

    it('converts a segment that reaches only one of the points', () => {
      const segment = ['A = Point(0, 0)', 'B = Point(3, 0)', 's = Segment(A, B)'];
      const loaded = load(...segment, 'P = Intersection(s, c)[1]', 'Q = Intersection(s, c)[2]');
      expect(asPoint(loaded.getObject('P').value).x).toBeCloseTo(2);
      expect(loaded.getObject('Q').value).toBeNull();
      loaded.movePoint('A', -3, 0);
      expect(asPoint(loaded.getObject('Q').value).x).toBeCloseTo(-2);
    });
  });
});

describe('line styles in files', () => {
  it('survive the round trip', () => {
    const k = new Kernel();
    for (const d of ['A = Point(0, 0)', 'B = Point(2, 0)', 's = Segment(A, B)', 'β = Line(A, B)', 'f(x) = x^2']) {
      k.define(d);
    }
    k.setLineStyle('s', { dash: 'dash-dotted', width: 'very-thick', color: 'teal' });
    k.setLineStyle('β', { color: 'red' });
    k.setLineStyle('f', { dash: 'dotted' });
    const text = serializeConstruction(k);
    expect(text).toContain('# style s dash-dotted very-thick teal\n');
    const copy = new Kernel();
    loadConstruction(copy, text);
    for (const label of ['s', 'β', 'f']) {
      expect(copy.getObject(label).lineStyle).toEqual(k.getObject(label).lineStyle);
    }
  });

  it('do not get in the way when they make no sense', () => {
    const k = new Kernel();
    const text = ['A = Point(0, 0)', '# style A red', '# style nobody red', '# style guide: see below', '# style A pink'];
    expect(loadConstruction(k, text.join('\n'))).toBe(1);
    expect(k.getObject('A').lineStyle).toBeUndefined();
  });
});

it('keeps how angles are shown', () => {
  const k = new Kernel();
  for (const d of ['A = Point(1, 0)', 'B = Point(0, 0)', 'C = Point(1, 1)', 'α = Angle(A, B, C)']) k.define(d);
  k.setAngleStyle('α', { label: 'name', mark: 'triple-arc', radius: 76 });
  k.setLineStyle('α', { width: 'thick' });
  const text = serializeConstruction(k);
  expect(text).toContain('# angleStyle α name triple-arc 76\n');
  const copy = new Kernel();
  loadConstruction(copy, `${text}\n# angleStyle A tick\n# angleStyle nobody tick\n`);
  expect(copy.getObject('α')).toMatchObject({
    angleStyle: { label: 'name', mark: 'triple-arc', radius: 76 },
    lineStyle: { width: 'thick' },
  });
});

it("keeps an angle's own label, whatever it says", () => {
  const k = new Kernel();
  for (const d of ['A = Point(1, 0)', 'B = Point(0, 0)', 'C = Point(1, 1)', 'α = Angle(A, B, C)']) k.define(d);
  k.setAngleStyle('α', { text: 'none # of  these tick 30', mark: 'double-arc' });
  const text = serializeConstruction(k);
  const copy = new Kernel();
  loadConstruction(copy, text);
  expect(copy.getObject('α').angleStyle).toEqual({
    label: 'text',
    text: 'none # of these tick 30',
    mark: 'double-arc',
  });
  expect(serializeConstruction(copy)).toBe(text);
});
