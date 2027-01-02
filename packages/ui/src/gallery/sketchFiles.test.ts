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
import { Kernel, LINE_COLORS, loadConstruction, parseLineStyles, type Point2 } from 'kernel';
import { toTkzEuclid } from 'renderer';
import { SKETCHES, TOPICS } from './sketchFiles';

/**
 * What each drawing claims, as expressions that are zero (up to rounding)
 * however its points are moved.
 */
const CLAIMS: Record<string, string[]> = {
  thales: ['γ - 90'],
  // Equal on the same side of AB, and adding up to 180° on opposite sides.
  'inscribed-angle': ['min(abs(γ - δ), abs(γ + δ - 180))', 'min(abs(2 * γ - ω), abs(360 - 2 * γ - ω))'],
  'power-of-a-point': ['x - y', '|OB| - 4', '|OD| - 4'],
  tangents: ['|PS| - |PT|', 'σ - 90', 'τ - 90'],
  'radical-center': ['Distance(X, r)'],
  ptolemy: ['x - y'],
  butterfly: ['|XM| - |MY|'],
  poncelet: ['Distance(I, Line(B, C)) - r', '|OB| - R', '|OC| - R'],
  pythagoras: ['x - y', '|CG| - sqrt(2) * |BC|', '|CL| - sqrt(2) * |CA|'],
  'euler-line': ['Distance(G, l)', 'f - 2'],
  'nine-point-circle': ['P', 'Q', 'R', 'U', 'V', 'W'].map(
    (point) => `|${point}K| / sin(Angle(${point}, L, K) * pi / 180) - |LK| / sin(Angle(K, M, L) * pi / 180)`,
  ),
  'incircle-excircles': ['I', 'J', 'K', 'L'].flatMap((center) => [
    `Distance(${center}, a) - Distance(${center}, b)`,
    `Distance(${center}, b) - Distance(${center}, c)`,
  ]),
  ceva: ['x - 1'],
  'fermat-point': ['Distance(F, Line(C, M))', 'α - 120', 'β - 120', '|AK| - |BL|', '|BL| - |CM|', 's - |AK|'],
  napoleon: ['|XY| - |YZ|', '|YZ| - |ZX|'],
  morley: ['|XY| - |YZ|', '|YZ| - |ZX|'],
  'simson-line': ['Distance(K, s)'],
  varignon: ['x - 1/2', '|KL| - |MN|', '|LM| - |NK|'],
  'van-aubel': ['|KM| - |LN|', 'φ - 90'],
  pappus: ['Distance(Y, p)'],
  pascal: ['Distance(Z, l)'],
  desargues: ['Distance(X, l)'],
  'equilateral-triangle': ['|AB| - |BC|', '|BC| - |CA|', '|AM| - |MB|', 'μ - 90'],
  'regular-pentagon': ['|AB| - |BC|', '|BC| - |CD|', '|CD| - |DE|', '|DE| - |EA|', '|AB| - |AN|'],
  'geometric-mean': ['x - y', 'γ - 90', 'η - 90'],
  homothety: ['x - k^2', '|DE| - abs(k) * |AB|'],
  cardioid: [],
  theodorus: ['|OS| - sqrt(17) * |OA|', '|RS| - |OA|'],
  sine: ['S.y - sin(t * pi / 180)', '|OP| - 1'],
  'tangent-to-a-curve': ['Slope(P, Q) - (3 * a^2 / 10 - 1)'],
};

/** Small, repeatable pseudo-random numbers in [-1, 1). */
function wobble(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return (state / 2147483648) * 2 - 1;
  };
}

function load(source: string): Kernel {
  const kernel = new Kernel();
  loadConstruction(kernel, source);
  return kernel;
}

describe('the gallery', () => {
  it('has a claim to test for every drawing', () => {
    expect(SKETCHES.map(({ id }) => id).sort()).toEqual(Object.keys(CLAIMS).sort());
  });

  describe.each(SKETCHES)('$id', ({ id, title, topic, about, tryThis, source }) => {
    it('has its texts, and styles that exist', () => {
      expect([title, about, tryThis].every(Boolean)).toBe(true);
      expect(TOPICS).toContain(topic);
      const styled = source.match(/^# style .+$/gm) ?? [];
      expect(parseLineStyles(source)).toHaveLength(styled.length);
      for (const line of styled) {
        const words = line.split(' ').slice(3);
        const known = ['solid', 'dashed', 'dotted', 'dash-dotted', 'thin', 'normal', 'thick', 'very-thick'];
        for (const word of words) expect([...known, ...LINE_COLORS]).toContain(word);
      }
    });

    it('draws everything and can be exported', () => {
      const objects = load(source).listObjects();
      expect(objects.filter(({ value }) => value === null)).toEqual([]);
      expect(toTkzEuclid(objects)).not.toMatch(/NaN|Infinity|undefined/);
    });

    it('is true, also when its points are moved', () => {
      for (let seed = 0; seed <= 10; seed++) {
        const kernel = load(source);
        const random = wobble(seed);
        // The first time as it is saved, then with everything moved.
        for (const object of seed === 0 ? [] : kernel.listObjects()) {
          const { x, y } = (object.value ?? {}) as Point2;
          if (object.slider) {
            const { min, max } = object.slider;
            kernel.setSliderValue(object.id, min + ((random() + 1) / 2) * (max - min));
          } else if (object.kind === 'point' && object.deps.length === 0 && !object.hidden) {
            kernel.movePoint(object.id, x + 0.4 * random(), y + 0.4 * random());
          } else if (kernel.canMoveAlong(object)) {
            kernel.moveAttachedPoint(object.id, x + 0.4 * random(), y + 0.4 * random());
          }
        }
        for (const claim of CLAIMS[id]) {
          expect(Math.abs(Number(kernel.evaluate(claim))), `${claim} (seed ${seed})`).toBeLessThan(1e-6);
        }
      }
    });
  });
});
