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

import { describe, expect, it, vi } from 'vitest';
import type { GeoObject } from 'kernel';
import { clipLineToBounds, renderObjects, type Primitive } from './scene.js';
import type { Size, Viewport } from './viewport.js';

const SIZE: Size = { width: 400, height: 400 };
// Center (0,0), scale 50 → world bounds x,y ∈ [-4, 4].
const VP: Viewport = { centerX: 0, centerY: 0, scale: 50 };

let counter = 0;
function object(kind: GeoObject['kind'], value: unknown): GeoObject {
  const label = `o${counter++}`;
  return {
    id: `obj_${counter}`,
    label,
    kind,
    definition: label,
    rhs: label,
    deps: [],
    value,
  } as GeoObject;
}

const point = (x: number, y: number) => ({ kind: 'point', x, y });

function firstPrimitive(rendered: ReturnType<typeof renderObjects>): Primitive {
  const primitives = rendered[0].primitives;
  expect(primitives.length).toBeGreaterThan(0);
  return primitives[0];
}

describe('renderObjects — points', () => {
  it('renders a dot and a label', () => {
    const rendered = renderObjects([object('point', point(1, 2))], VP, SIZE);
    expect(rendered[0].kind).toBe('point');
    const primitives = rendered[0].primitives;
    expect(primitives).toHaveLength(2);
    const dot = primitives[0];
    expect(dot.type).toBe('dot');
    if (dot.type === 'dot') {
      // World (1, 2) → screen (200 + 50, 200 - 100).
      expect(dot.center.x).toBeCloseTo(250);
      expect(dot.center.y).toBeCloseTo(100);
      expect(dot.radius).toBe(4);
    }
    const label = primitives[1];
    expect(label.type).toBe('label');
    if (label.type === 'label') {
      expect(label.text).toBe(rendered[0].label);
    }
  });
});

describe('renderObjects — lines', () => {
  it('clips an infinite line to the viewport', () => {
    // Line y = x through the origin.
    const line = object('line', { kind: 'line', a: 1, b: -1, c: 0 });
    const primitives = renderObjects([line], VP, SIZE)[0].primitives;
    expect(primitives).toHaveLength(1);
    const segment = primitives[0];
    expect(segment.type).toBe('segment');
    if (segment.type === 'segment') {
      // Endpoints at (-4,-4) → screen (0, 400) and (4,4) → screen (400, 0).
      expect(segment.a.x).toBeCloseTo(0);
      expect(segment.a.y).toBeCloseTo(400);
      expect(segment.b.x).toBeCloseTo(400);
      expect(segment.b.y).toBeCloseTo(0);
    }
  });

  it('handles vertical and horizontal lines', () => {
    const vertical = renderObjects([object('line', { kind: 'line', a: 1, b: 0, c: 2 })], VP, SIZE)[0];
    const vSeg = vertical.primitives[0];
    expect(vSeg.type).toBe('segment');
    if (vSeg.type === 'segment') {
      expect(vSeg.a.x).toBeCloseTo(300); // x = 2 → screen 200 + 2*50
      expect(vSeg.b.x).toBeCloseTo(300);
      expect(vSeg.a.y).toBeCloseTo(400); // full height
      expect(vSeg.b.y).toBeCloseTo(0);
    }

    const horizontal = renderObjects([object('line', { kind: 'line', a: 0, b: 1, c: -1 })], VP, SIZE)[0];
    const hSeg = horizontal.primitives[0];
    if (hSeg.type === 'segment') {
      expect(hSeg.a.y).toBeCloseTo(250); // y = -1 → screen 200 + 50
      expect(hSeg.b.y).toBeCloseTo(250);
      expect(hSeg.a.x).toBeCloseTo(0);
      expect(hSeg.b.x).toBeCloseTo(400);
    }
  });

  it('renders nothing for a line outside the viewport', () => {
    const line = object('line', { kind: 'line', a: 0, b: 1, c: 100 }); // y = 100
    expect(renderObjects([line], VP, SIZE)[0].primitives).toHaveLength(0);
  });
});

describe('clipLineToBounds', () => {
  const rect = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };

  it('clips y = x to the rectangle corners', () => {
    const endpoints = clipLineToBounds({ kind: 'line', a: 1, b: -1, c: 0 }, rect);
    expect(endpoints).not.toBeNull();
    expect(endpoints![0].x).toBeCloseTo(-1);
    expect(endpoints![0].y).toBeCloseTo(-1);
    expect(endpoints![1].x).toBeCloseTo(1);
    expect(endpoints![1].y).toBeCloseTo(1);
  });

  it('returns null for a parallel line outside the rectangle', () => {
    expect(clipLineToBounds({ kind: 'line', a: 0, b: 1, c: 5 }, rect)).toBeNull();
    expect(clipLineToBounds({ kind: 'line', a: 1, b: 0, c: 5 }, rect)).toBeNull();
  });

  it('handles a line that only grazes a corner', () => {
    // y = x + 2 touches (-1, 1) only.
    const endpoints = clipLineToBounds({ kind: 'line', a: 1, b: -1, c: -2 }, rect);
    // Grazing produces a degenerate interval → null.
    expect(endpoints).toBeNull();
  });
});

describe('renderObjects — segments, circles, point lists, numbers', () => {
  it('renders a segment between its endpoints', () => {
    const seg = object('segment', {
      kind: 'segment',
      p1: point(-1, -1),
      p2: point(1, 1),
    });
    const primitives = renderObjects([seg], VP, SIZE)[0].primitives;
    expect(primitives).toHaveLength(1);
    expect(primitives[0].type).toBe('segment');
  });

  it('scales the circle radius by the viewport scale', () => {
    const c = object('circle', { kind: 'circle', center: point(0, 0), radius: 2 });
    const circle = firstPrimitive(renderObjects([c], VP, SIZE));
    expect(circle.type).toBe('circle');
    if (circle.type === 'circle') {
      expect(circle.radius).toBeCloseTo(100); // 2 units × 50 px/unit
      expect(circle.center.x).toBeCloseTo(200);
      expect(circle.center.y).toBeCloseTo(200);
    }
  });

  it('renders each point of a point list with an indexed label', () => {
    const pts = object('points', [point(0, 0), point(1, 1), point(2, 0)]);
    const primitives = renderObjects([pts], VP, SIZE)[0].primitives;
    // A dot and a label per point.
    expect(primitives).toHaveLength(6);
    const labels = primitives.filter((p) => p.type === 'label');
    expect(labels.map((l) => (l.type === 'label' ? l.text : ''))).toEqual([
      `${pts.label}_1`,
      `${pts.label}_2`,
      `${pts.label}_3`,
    ]);
  });

  it('renders nothing for numbers', () => {
    expect(renderObjects([object('number', 42)], VP, SIZE)[0].primitives).toHaveLength(0);
  });
});

describe('renderObjects — functions', () => {
  function functionObject(expression: string): GeoObject {
    return object('function', { kind: 'function', variable: 'x', expression });
  }

  it('samples a smooth function into a polyline', () => {
    const f = functionObject('x^2');
    const evalFunction = (obj: GeoObject, x: number) => {
      const expr = (obj.value as { expression: string }).expression;
      // Tiny evaluator for the test expressions used here.
      if (expr === 'x^2') return x * x;
      if (expr === '1/x') return 1 / x;
      throw new Error(`unsupported: ${expr}`);
    };
    const primitives = renderObjects([f], VP, SIZE, { evalFunction })[0].primitives;
    expect(primitives.length).toBeGreaterThanOrEqual(1);
    const polyline = primitives[0];
    expect(polyline.type).toBe('polyline');
    if (polyline.type === 'polyline') {
      // ~2 samples per pixel across 400px → a few hundred points.
      expect(polyline.points.length).toBeGreaterThan(100);
      expect(polyline.points.length).toBeLessThan(400);
      expect(polyline.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
  });

  it('splits the curve at an asymptote (1/x)', () => {
    const f = functionObject('1/x');
    const evalFunction = (obj: GeoObject, x: number) => {
      const expr = (obj.value as { expression: string }).expression;
      if (expr === '1/x') return x === 0 ? Infinity : 1 / x;
      throw new Error(`unsupported: ${expr}`);
    };
    const primitives = renderObjects([f], VP, SIZE, { evalFunction })[0].primitives;
    // Left and right branches of the hyperbola.
    expect(primitives.length).toBe(2);
    expect(primitives.every((p) => p.type === 'polyline')).toBe(true);
  });

  it('skips non-finite values', () => {
    const f = functionObject('x^2');
    const evalFunction = () => NaN;
    const primitives = renderObjects([f], VP, SIZE, { evalFunction })[0].primitives;
    expect(primitives).toHaveLength(0);
  });

  it('treats throwing evaluators as gaps', () => {
    const f = functionObject('x^2');
    const primitives = renderObjects([f], VP, SIZE, {
      evalFunction: () => {
        throw new Error('boom');
      },
    })[0].primitives;
    expect(primitives).toHaveLength(0);
  });

  it('renders nothing without an evalFunction option', () => {
    const f = functionObject('x^2');
    expect(renderObjects([f], VP, SIZE)[0].primitives).toHaveLength(0);
  });

  it('clamps extreme values so screen coordinates stay bounded', () => {
    const f = functionObject('x^2');
    // Far above the visible band, but finite: clamped, not gapped.
    const evalFunction = () => 100;
    const primitives = renderObjects([f], VP, SIZE, { evalFunction })[0].primitives;
    expect(primitives).toHaveLength(1);
    const polyline = primitives[0];
    if (polyline.type === 'polyline') {
      for (const p of polyline.points) {
        expect(Number.isFinite(p.y)).toBe(true);
        expect(Math.abs(p.y)).toBeLessThan(SIZE.height * 10);
      }
    }
  });

  it('treats astronomically large values as gaps', () => {
    const f = functionObject('x^2');
    const evalFunction = () => 1e12; // beyond the absolute limit
    const primitives = renderObjects([f], VP, SIZE, { evalFunction })[0].primitives;
    expect(primitives).toHaveLength(0);
  });
});
describe('renderObjects — measurement marks', () => {
  /** A measurement number object referencing `deps` (labels). */
  function measurement(
    value: number,
    deps: string[],
    kind: 'length' | 'angle' | 'area',
  ): GeoObject {
    const obj = object('number', value);
    obj.deps = deps;
    obj.measurement = kind;
    return obj;
  }

  it('renders a length label at the measured segment (offset, upper side)', () => {
    const p1 = object('point', point(0, 0));
    const p2 = object('point', point(2, 0));
    const s = object('segment', { kind: 'segment', p1: point(0, 0), p2: point(2, 0) });
    s.deps = [p1.label, p2.label];
    const d = measurement(2, [s.label], 'length');
    const primitives = renderObjects([p1, p2, s, d], VP, SIZE)[3].primitives;
    expect(primitives).toHaveLength(1);
    const label = primitives[0];
    expect(label.type).toBe('label');
    if (label.type === 'label') {
      // Midpoint of (200,200)–(300,200), pushed 12px up (screen y is down).
      expect(label.position.x).toBeCloseTo(250);
      expect(label.position.y).toBeCloseTo(188);
      // The mark references the segment's endpoints: |AB| = 5-style.
      expect(label.text).toBe(`|${p1.label}${p2.label}| = 2`);
      // Centered on the mark position, not left-anchored at it.
      expect(label.anchor).toBe('middle');
    }
  });

  it('falls back to the segment label when it has no endpoint labels', () => {
    // A segment built from anonymous points has no endpoint labels.
    const s = object('segment', { kind: 'segment', p1: point(0, 0), p2: point(2, 0) });
    const d = measurement(2, [s.label], 'length');
    const primitives = renderObjects([s, d], VP, SIZE)[1].primitives;
    const label = primitives[0];
    if (label.type === 'label') {
      expect(label.text).toBe(`|${s.label}| = 2`);
    }
  });

  it('renders a length label for a two-point measurement', () => {
    const p1 = object('point', point(0, 0));
    const p2 = object('point', point(0, 2));
    const d = measurement(2, [p1.label, p2.label], 'length');
    const primitives = renderObjects([p1, p2, d], VP, SIZE)[2].primitives;
    expect(primitives).toHaveLength(1);
    const label = primitives[0];
    if (label.type === 'label') {
      // Midpoint of (200,200)–(200,100); perpendicular is horizontal → left.
      expect(label.position.x).toBeCloseTo(188);
      expect(label.position.y).toBeCloseTo(150);
      expect(label.text).toBe(`|${p1.label}${p2.label}| = 2`);
    }
  });

  it('renders an angle arc and a degree label at the vertex', () => {
    const arm1 = object('point', point(1, 0));
    const vertex = object('point', point(0, 0));
    const arm2 = object('point', point(-1, 1));
    const a = measurement(135, [arm1.label, vertex.label, arm2.label], 'angle');
    const [arc, label] = renderObjects([arm1, vertex, arm2, a], VP, SIZE)[3].primitives;
    if (arc.type !== 'polyline' || label.type !== 'label') throw new Error('expected arc and label');
    // Vertex (200,200), arm1 east, arm2 north-west, the short way.
    expect(arc.points).toHaveLength(25);
    expect(arc.points[0].x).toBeCloseTo(226);
    expect(arc.points[0].y).toBeCloseTo(200);
    expect(arc.points[24].x).toBeCloseTo(200 - 26 * Math.SQRT1_2);
    expect(arc.points[24].y).toBeCloseTo(200 - 26 * Math.SQRT1_2);
    expect(label.text).toBe('135°');
    expect(label.anchor).toBe('middle');
    // On the bisector, 40px from the vertex.
    expect(label.position.x).toBeCloseTo(200 + 40 * Math.cos((67.5 * Math.PI) / 180));
    expect(label.position.y).toBeCloseTo(200 - 40 * Math.sin((67.5 * Math.PI) / 180));
  });

  it('draws the marks and the name of an angle instead of its value', () => {
    const arm1 = object('point', point(1, 0));
    const vertex = object('point', point(0, 0));
    const arm2 = object('point', point(1, 1));
    const render = (angleStyle: GeoObject['angleStyle']) => {
      const a = measurement(45, [arm1.label, vertex.label, arm2.label], 'angle');
      a.angleStyle = angleStyle;
      return { a, primitives: renderObjects([arm1, vertex, arm2, a], VP, SIZE)[3].primitives };
    };
    const types = (style: GeoObject['angleStyle']) => render(style).primitives.map((p) => p.type);
    expect(types({ label: 'none' })).toEqual(['polyline']);
    expect(types({ label: 'none', mark: 'triple-arc' })).toEqual(['polyline', 'polyline', 'polyline']);
    expect(types({ mark: 'double-tick' })).toEqual(['polyline', 'segment', 'segment', 'label']);
    const normal = render({}).primitives;
    expect(normal[1]).toMatchObject({ dragOffset: { dx: 0, dy: 0 } });
    expect(render({ radius: 90 }).primitives[0]).not.toEqual(normal[0]);
    // A label that starts being dragged does not jump.
    const far = render({ radius: 90 });
    const label = far.primitives[1];
    if (label.type !== 'label') throw new Error('no label');
    far.a.labelOffset = label.dragOffset;
    expect(label.dragOffset).not.toEqual({ dx: 0, dy: 0 });
    const dragged = renderObjects([arm1, vertex, arm2, far.a], VP, SIZE)[3].primitives[1];
    if (dragged.type !== 'label') throw new Error('no label');
    expect(dragged.position.x).toBeCloseTo(label.position.x);
    expect(dragged.position.y).toBeCloseTo(label.position.y);
    const { a, primitives } = render({ label: 'name' });
    expect(primitives[1]).toMatchObject({ type: 'label', text: a.label });
  });

  describe('right angles', () => {
    const arm1 = object('point', point(1, 0));
    const vertex = object('point', point(0, 0));
    const arm2 = object('point', point(0, 1));
    const mark = (value: number, options = {}, deps = [arm1, vertex, arm2]) => {
      const a = measurement(value, deps.map((d) => d.label), 'angle');
      return renderObjects([arm1, vertex, arm2, a], VP, SIZE, options)[3].primitives;
    };

    it('get a square without a value by default, whatever the order of the arms', () => {
      for (const deps of [[arm1, vertex, arm2], [arm2, vertex, arm1]]) {
        const primitives = mark(90, {}, deps);
        expect(primitives.map((p) => p.type)).toEqual(['polyline', 'polyline']);
        const [corner, sides] = primitives;
        if (corner.type !== 'polyline' || sides.type !== 'polyline') throw new Error();
        const expected = [[214, 200], [214, 186], [200, 186]];
        corner.points.forEach((p, i) => {
          expect(p.x).toBeCloseTo(expected[i][0]);
          expect(p.y).toBeCloseTo(expected[i][1]);
        });
        expect(sides.passive).toBe(true); // clicks go to the arms
      }
    });

    it('get an arc with a dot inside in the other style', () => {
      const [arc, dot] = mark(90, { rightAngleStyle: 'arc-dot' });
      expect(arc.type).toBe('polyline');
      if (dot.type !== 'dot') throw new Error('expected a dot');
      expect(dot.center.x).toBeCloseTo(200 + 13 * Math.SQRT1_2);
      expect(dot.center.y).toBeCloseTo(200 - 13 * Math.SQRT1_2);
    });

    it('tolerate rounding noise, but not angles that only display as 90', () => {
      expect(mark(90 - 1e-10).some((p) => p.type === 'label')).toBe(false);
      const label = mark(89.999).find((p) => p.type === 'label');
      expect(label?.type === 'label' && label.text).toBe('90°');
    });
  });

  it('draws nothing when the measured geometry cannot be resolved', () => {
    // Wrong dep count for an angle.
    const vertex = object('point', point(0, 0));
    const badAngle = measurement(90, [vertex.label], 'angle');
    // Unresolvable dep for a length.
    const badLength = measurement(2, ['missing'], 'length');
    // Point-line distance: no segment or point pair to anchor the mark.
    const p = object('point', point(0, 0));
    const l = object('line', { kind: 'line', a: 0, b: 1, c: 2 });
    const pointLine = measurement(2, [p.label, l.label], 'length');
    // Too few deps for a polygon area.
    const badArea = measurement(2, [p.label, p.label], 'area');
    const rendered = renderObjects(
      [vertex, badAngle, badLength, p, l, pointLine, badArea],
      VP,
      SIZE,
    );
    expect(rendered[1].primitives).toHaveLength(0);
    expect(rendered[2].primitives).toHaveLength(0);
    expect(rendered[5].primitives).toHaveLength(0);
    expect(rendered[6].primitives).toHaveLength(0);
  });

  it('renders a filled disc and a value label for a circle area', () => {
    const c = object('circle', { kind: 'circle', center: point(0, 0), radius: 2 });
    const a = measurement(Math.PI * 4, [c.label], 'area');
    const primitives = renderObjects([c, a], VP, SIZE)[1].primitives;
    expect(primitives).toHaveLength(2);
    const disc = primitives[0];
    expect(disc.type).toBe('circle');
    if (disc.type === 'circle') {
      // World radius 2 → screen radius 100 (scale 50).
      expect(disc.filled).toBe(true);
      expect(disc.radius).toBeCloseTo(100);
      expect(disc.center.x).toBeCloseTo(200);
      expect(disc.center.y).toBeCloseTo(200);
    }
    const label = primitives[1];
    expect(label.type).toBe('label');
    if (label.type === 'label') {
      // The value sits at the circle's center, centered on the position.
      expect(label.position.x).toBeCloseTo(200);
      expect(label.position.y).toBeCloseTo(200);
      expect(label.text).toBe(String(parseFloat((Math.PI * 4).toFixed(2))));
      expect(label.anchor).toBe('middle');
    }
  });

  it('renders a filled polygon and a value label at the centroid', () => {
    const p1 = object('point', point(0, 0));
    const p2 = object('point', point(2, 0));
    const p3 = object('point', point(0, 2));
    const a = measurement(2, [p1.label, p2.label, p3.label], 'area');
    const primitives = renderObjects([p1, p2, p3, a], VP, SIZE)[3].primitives;
    expect(primitives).toHaveLength(2);
    const polygon = primitives[0];
    expect(polygon.type).toBe('polygon');
    if (polygon.type === 'polygon') {
      // The three vertices in screen coordinates.
      expect(polygon.points).toEqual([
        { x: 200, y: 200 },
        { x: 300, y: 200 },
        { x: 200, y: 100 },
      ]);
    }
    const label = primitives[1];
    expect(label.type).toBe('label');
    if (label.type === 'label') {
      // Centroid (2/3, 2/3) → screen (200 + 100/3, 200 − 100/3).
      expect(label.position.x).toBeCloseTo(200 + 100 / 3);
      expect(label.position.y).toBeCloseTo(200 - 100 / 3);
      expect(label.text).toBe('2');
      expect(label.anchor).toBe('middle');
    }
  });
});

describe('renderObjects — label offsets', () => {
  it('shifts a point label by its user offset', () => {
    const p = object('point', point(1, 2));
    p.labelOffset = { dx: 20, dy: -10 };
    const primitives = renderObjects([p], VP, SIZE)[0].primitives;
    const label = primitives[1];
    expect(label.type).toBe('label');
    if (label.type === 'label') {
      // Default label spot (250 + 8, 100 + 12 — below right, matching
      // tkz-euclide's default) plus the user offset.
      expect(label.position.x).toBeCloseTo(258 + 20);
      expect(label.position.y).toBeCloseTo(112 - 10);
    }
  });

  it('shifts a measurement label by its user offset', () => {
    const s = object('segment', { kind: 'segment', p1: point(0, 0), p2: point(2, 0) });
    const d = object('number', 2);
    d.deps = [s.label];
    d.measurement = 'length';
    d.labelOffset = { dx: 0, dy: -30 };
    const primitives = renderObjects([s, d], VP, SIZE)[1].primitives;
    const label = primitives[0];
    if (label.type === 'label') {
      // Default spot (250, 188) plus the user offset.
      expect(label.position.x).toBeCloseTo(250);
      expect(label.position.y).toBeCloseTo(158);
    }
  });
});

describe('renderObjects — hidden objects', () => {
  it('renders nothing for hidden objects', () => {
    const visible = object('point', point(1, 2));
    const hidden = { ...object('point', point(3, 4)), hidden: true };
    const rendered = renderObjects([visible, hidden], VP, SIZE);
    expect(rendered).toHaveLength(1);
    expect(rendered[0].id).toBe(visible.id);
  });

  it('hides a length mark when its measured segment is hidden', () => {
    const s = object('segment', { kind: 'segment', p1: point(0, 0), p2: point(2, 0) });
    const d = object('number', 2);
    d.deps = [s.label];
    d.measurement = 'length';
    // Baseline: the mark renders next to the visible segment.
    expect(renderObjects([s, d], VP, SIZE)[1].primitives.length).toBeGreaterThan(0);
    // Hiding the segment hides its mark too — the measurement object
    // itself stays in the list, but draws nothing.
    const rendered = renderObjects([{ ...s, hidden: true }, d], VP, SIZE);
    expect(rendered).toHaveLength(1);
    expect(rendered[0].id).toBe(d.id);
    expect(rendered[0].primitives).toHaveLength(0);
  });
});

describe('renderObjects — nonexistent objects', () => {
  it('draws nothing for a point whose intersection does not exist', () => {
    const rendered = renderObjects([object('point', null)], VP, SIZE);
    expect(rendered).toHaveLength(1);
    expect(rendered[0].primitives).toHaveLength(0);
  });

  it('draws nothing for a propagated nonexistent object (line, segment, circle)', () => {
    const rendered = renderObjects(
      [object('line', null), object('segment', null), object('circle', null)],
      VP,
      SIZE,
    );
    for (const r of rendered) {
      expect(r.primitives).toHaveLength(0);
    }
  });

  it('plots nothing for a function that depends on a nonexistent point', () => {
    const missing = object('point', null);
    const fn = object('function', {
      kind: 'function',
      variable: 'x',
      expression: 'x^2',
    });
    fn.deps = [missing.label];
    const evalFunction = vi.fn(() => 1);
    const rendered = renderObjects([missing, fn], VP, SIZE, { evalFunction });
    expect(rendered[1].primitives).toHaveLength(0);
    // The function is never sampled while its dependency is missing.
    expect(evalFunction).not.toHaveBeenCalled();
  });
});
