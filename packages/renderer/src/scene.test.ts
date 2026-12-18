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

  it('renders each point of a point list', () => {
    const pts = object('points', [point(0, 0), point(1, 1), point(2, 0)]);
    const primitives = renderObjects([pts], VP, SIZE)[0].primitives;
    expect(primitives).toHaveLength(3);
    expect(primitives.every((p) => p.type === 'dot')).toBe(true);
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