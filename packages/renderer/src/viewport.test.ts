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
import type { GeoObject, Point2 } from 'kernel';
import {
  buildGrid,
  fitToObjects,
  gridSnapStep,
  gridStep,
  MAX_SCALE,
  MIN_SCALE,
  MINOR_DIVISIONS,
  niceStep,
  panBy,
  screenToWorld,
  snapToStep,
  worldBounds,
  worldToScreen,
  zoomAt,
  type Size,
  type Viewport,
} from './viewport.js';

const SIZE: Size = { width: 800, height: 600 };
const VP: Viewport = { centerX: 0, centerY: 0, scale: 50 };

function object(label: string, value: unknown): GeoObject {
  return {
    id: `obj_${label}`,
    label,
    kind: 'point',
    definition: label,
    rhs: label,
    deps: [],
    value,
  } as GeoObject;
}

describe('worldToScreen / screenToWorld', () => {
  it('maps the viewport center to the canvas center', () => {
    expect(worldToScreen({ kind: 'point', x: 0, y: 0 }, VP, SIZE)).toEqual({ x: 400, y: 300 });
  });

  it('flips the y-axis (world +y is up, screen +y is down)', () => {
    const above = worldToScreen({ kind: 'point', x: 0, y: 2 }, VP, SIZE);
    expect(above.y).toBeLessThan(300);
    const below = worldToScreen({ kind: 'point', x: 0, y: -2 }, VP, SIZE);
    expect(below.y).toBeGreaterThan(300);
  });

  it('scales by pixels per world unit', () => {
    const p = worldToScreen({ kind: 'point', x: 3, y: 0 }, VP, SIZE);
    expect(p.x).toBe(400 + 3 * 50);
  });

  it('round-trips world → screen → world', () => {
    const original: Point2 = { kind: 'point', x: 1.234, y: -5.678 };
    const back = screenToWorld(worldToScreen(original, VP, SIZE), VP, SIZE);
    expect(back.x).toBeCloseTo(original.x);
    expect(back.y).toBeCloseTo(original.y);
  });

  it('round-trips screen → world → screen at an off-center viewport', () => {
    const vp: Viewport = { centerX: 10, centerY: -3, scale: 23.7 };
    const screen = { x: 123, y: 456 };
    const back = worldToScreen(screenToWorld(screen, vp, SIZE), vp, SIZE);
    expect(back.x).toBeCloseTo(screen.x);
    expect(back.y).toBeCloseTo(screen.y);
  });
});

describe('worldBounds', () => {
  it('derives the visible rectangle from the viewport', () => {
    const bounds = worldBounds(VP, SIZE);
    expect(bounds.xMin).toBe(-8); // 800 / (2 * 50)
    expect(bounds.xMax).toBe(8);
    expect(bounds.yMin).toBe(-6); // 600 / (2 * 50)
    expect(bounds.yMax).toBe(6);
  });
});

describe('zoomAt', () => {
  it('keeps the world point under the cursor fixed', () => {
    const cursor = { x: 550, y: 180 };
    const anchorWorld = screenToWorld(cursor, VP, SIZE);
    const zoomed = zoomAt(VP, 1.7, cursor, SIZE);
    const after = worldToScreen(anchorWorld, zoomed, SIZE);
    expect(after.x).toBeCloseTo(cursor.x);
    expect(after.y).toBeCloseTo(cursor.y);
    expect(zoomed.scale).toBeCloseTo(VP.scale * 1.7);
  });

  it('zooms out for factors below 1', () => {
    const zoomed = zoomAt(VP, 0.5, { x: 400, y: 300 }, SIZE);
    expect(zoomed.scale).toBeCloseTo(25);
    // Center zoom keeps the center fixed.
    expect(zoomed.centerX).toBeCloseTo(0);
    expect(zoomed.centerY).toBeCloseTo(0);
  });

  it('clamps the scale to sane limits', () => {
    expect(zoomAt(VP, 1e12, { x: 0, y: 0 }, SIZE).scale).toBe(MAX_SCALE);
    expect(zoomAt(VP, 1e-12, { x: 0, y: 0 }, SIZE).scale).toBe(MIN_SCALE);
  });
});

describe('panBy', () => {
  it('moves the center opposite to the drag direction', () => {
    // Dragging right/down moves the world left/up relative to the camera.
    const panned = panBy(VP, { x: 100, y: 50 });
    expect(panned.centerX).toBeCloseTo(-2); // 100px / 50px-per-unit
    expect(panned.centerY).toBeCloseTo(1); // screen y down → world y up
    expect(panned.scale).toBe(VP.scale);
  });
});

describe('niceStep', () => {
  it('picks the 1/2/5 × 10^n step closest to the target', () => {
    expect(niceStep(1.6)).toBe(2);
    expect(niceStep(0.7)).toBe(0.5);
    expect(niceStep(3.5)).toBe(5);
    expect(niceStep(35)).toBe(50);
    expect(niceStep(0.12)).toBeCloseTo(0.1);
    expect(niceStep(0.004)).toBeCloseTo(0.005);
  });

  it('never rounds up to a sparse multiple', () => {
    // The old "first step >= target" rule turned 61 into 100 (1.6× too
    // sparse); the nearest step stays close to the target.
    expect(niceStep(61)).toBe(50);
    expect(niceStep(0.61)).toBe(0.5);
  });

  it('keeps the step within ~1.6× of the target (dense at every zoom)', () => {
    // Adjacent 1/2/5 candidates differ by at most sqrt(5/2) ≈ 1.58.
    for (const target of [0.3, 0.8, 1, 7, 12, 61, 99, 1234]) {
      const step = niceStep(target);
      expect(step).toBeGreaterThanOrEqual(target / 1.6);
      expect(step).toBeLessThanOrEqual(target * 1.6);
    }
  });
});

describe('buildGrid', () => {
  it('produces adaptive major lines covering the viewport', () => {
    const grid = buildGrid(VP, SIZE);
    expect(grid.step).toBe(1); // niceStep(40/50 = 0.8)
    const majors = grid.vertical.filter((l) => l.tier === 'major');
    // x from -8 to 8 step 1 → 17 major lines.
    expect(majors).toHaveLength(17);
    expect(majors[0].world).toBe(-8);
    expect(majors[16].world).toBe(8);
    const hMajors = grid.horizontal.filter((l) => l.tier === 'major');
    expect(hMajors).toHaveLength(13); // y from -6 to 6 step 1
  });

  it('divides every major division into five minor lines', () => {
    const grid = buildGrid(VP, SIZE); // step 1, minor step 0.2
    expect(grid.minorStep).toBeCloseTo(0.2);
    const majors = grid.vertical.filter((l) => l.tier === 'major');
    for (let i = 0; i < majors.length - 1; i++) {
      const lo = majors[i].world;
      const hi = majors[i + 1].world;
      // Between two consecutive majors there are exactly MINOR_DIVISIONS-1 minors.
      const between = grid.vertical.filter((l) => l.tier === 'minor' && l.world > lo && l.world < hi);
      expect(between).toHaveLength(MINOR_DIVISIONS - 1);
      // ...and they are evenly spaced.
      between.forEach((l, j) => expect(l.world).toBeCloseTo(lo + (j + 1) * grid.minorStep, 9));
    }
  });

  it('draws on the integer lattice at the default zoom', () => {
    const grid = buildGrid(VP, SIZE);
    const majors = [...grid.vertical, ...grid.horizontal].filter((l) => l.tier === 'major');
    expect(majors.every((line) => Number.isInteger(line.world))).toBe(true);
  });

  it('keeps the major line spacing dense across zoom levels', () => {
    for (const scale of [0.01, 1, 50, 200, 10000]) {
      const grid = buildGrid({ centerX: 0, centerY: 0, scale }, SIZE);
      const spacingPx = grid.step * scale;
      expect(spacingPx).toBeGreaterThan(24);
      expect(spacingPx).toBeLessThan(66);
    }
  });

  it('reports axis positions when the origin is visible', () => {
    const grid = buildGrid(VP, SIZE);
    expect(grid.yAxisX).toBeCloseTo(400);
    expect(grid.xAxisY).toBeCloseTo(300);
  });

  it('reports null axes when the origin is off-screen', () => {
    const grid = buildGrid({ centerX: 100, centerY: 0, scale: 50 }, SIZE);
    expect(grid.yAxisX).toBeNull();
    expect(grid.xAxisY).not.toBeNull();
  });

  it('keeps the line count bounded across zoom levels', () => {
    // Minors multiply the line count by MINOR_DIVISIONS, so the bound scales.
    for (const scale of [MIN_SCALE, 0.01, 1, 100, MAX_SCALE]) {
      const grid = buildGrid({ centerX: 0, centerY: 0, scale }, SIZE);
      expect(grid.vertical.length).toBeLessThan(100 * MINOR_DIVISIONS);
      expect(grid.horizontal.length).toBeLessThan(100 * MINOR_DIVISIONS);
    }
  });
});

describe('gridStep / snapToStep', () => {
  it('the grid step adapts to the zoom level', () => {
    expect(gridStep({ centerX: 0, centerY: 0, scale: 50 }, SIZE)).toBe(1); // niceStep(0.8)
    expect(gridStep({ centerX: 0, centerY: 0, scale: 80 }, SIZE)).toBe(0.5); // niceStep(0.5)
    expect(gridStep({ centerX: 0, centerY: 0, scale: 1 }, SIZE)).toBe(50); // niceStep(40)
  });

  it('snaps to the minor grid lines, but to integers for coarser grids', () => {
    // Snap follows the *minor* step, so any visible intersection is a target.
    // Zoomed in (grid step 0.5, minor 0.1): snap to tenths.
    expect(gridSnapStep({ centerX: 0, centerY: 0, scale: 80 }, SIZE)).toBeCloseTo(0.1);
    // Zoomed in further (grid step 0.1, minor 0.02): snap to hundredths.
    expect(gridSnapStep({ centerX: 0, centerY: 0, scale: 400 }, SIZE)).toBeCloseTo(0.02);
    // Unit grid (minor 0.2): snap to the drawn minor lines, not just integers.
    expect(gridSnapStep({ centerX: 0, centerY: 0, scale: 50 }, SIZE)).toBeCloseTo(0.2);
    // Zoomed out (minor step 1 or coarser): integers, not the drawn step.
    expect(gridSnapStep({ centerX: 0, centerY: 0, scale: 10 }, SIZE)).toBe(1);
    expect(gridSnapStep({ centerX: 0, centerY: 0, scale: 1 }, SIZE)).toBe(1);
    // Never finer than a unit.
    for (const scale of [MIN_SCALE, 0.01, 1, 50, 200, 10000, MAX_SCALE]) {
      expect(gridSnapStep({ centerX: 0, centerY: 0, scale }, SIZE)).toBeLessThanOrEqual(1);
    }
    // The snap step is always a drawn grid line (major or minor).
    for (const scale of [MIN_SCALE, 0.01, 1, 50, 200, 10000, MAX_SCALE]) {
      const vp = { centerX: 0, centerY: 0, scale };
      const grid = buildGrid(vp, SIZE);
      const snap = gridSnapStep(vp, SIZE);
      const drawn = grid.vertical.some(
        (l) => Math.abs(l.world / snap - Math.round(l.world / snap)) < 1e-6,
      );
      expect(drawn).toBe(true);
    }
  });

  it('snaps to the nearest multiple, cleaning float noise', () => {
    expect(snapToStep(1.2, 1)).toBe(1);
    expect(snapToStep(1.6, 1)).toBe(2);
    expect(snapToStep(-1.2, 1)).toBe(-1);
    expect(snapToStep(2.6, 2)).toBe(2);
    expect(snapToStep(3, 2)).toBe(4); // ties round up
    expect(snapToStep(0.1 + 0.2, 0.1)).toBe(0.3); // 0.30000000000000004 → 0.3
    expect(snapToStep(1e-7, 1e-7)).toBe(1e-7); // tiny steps survive
  });
});

describe('buildGrid tiers', () => {
  it('emits both tiers at a unit step', () => {
    const grid = buildGrid(VP, SIZE); // step 1, minor 0.2
    const tiers = new Set([...grid.vertical, ...grid.horizontal].map((l) => l.tier));
    expect([...tiers].sort()).toEqual(['major', 'minor']);
  });

  it('emits majors on multiples of five at a unit step', () => {
    const grid = buildGrid(VP, SIZE);
    expect(grid.vertical.filter((l) => l.tier === 'major').map((l) => l.world)).toEqual([
      -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8,
    ]);
  });

  it('classifies consistently across zoom levels', () => {
    for (const scale of [1, 10, 50, 80, 200, 400, 10000]) {
      const grid = buildGrid({ centerX: 0, centerY: 0, scale }, SIZE);
      for (const line of [...grid.vertical, ...grid.horizontal]) {
        if (line.tier === 'major') {
          // A major sits exactly on a multiple of the major step.
          const ratio = line.world / grid.step;
          expect(Math.abs(ratio - Math.round(ratio))).toBeLessThanOrEqual(1e-9);
        } else {
          // A minor sits strictly between two majors.
          const ratio = line.world / grid.step;
          expect(Math.abs(ratio - Math.round(ratio))).toBeGreaterThan(1e-9);
        }
      }
    }
  });

  it('keeps minors evenly spaced between majors', () => {
    for (const scale of [1, 50, 200, 10000]) {
      const grid = buildGrid({ centerX: 0, centerY: 0, scale }, SIZE);
      const worlds = grid.vertical.map((l) => l.world);
      for (let i = 1; i < worlds.length; i++) {
        expect(worlds[i] - worlds[i - 1]).toBeCloseTo(grid.minorStep, 9);
      }
    }
  });
});

describe('fitToObjects', () => {
  it('frames points with a margin', () => {
    const objects = [object('A', { kind: 'point', x: 0, y: 0 }), object('B', { kind: 'point', x: 4, y: 0 })];
    const vp = fitToObjects(objects, SIZE);
    expect(vp).not.toBeNull();
    const bounds = worldBounds(vp!, SIZE);
    expect(bounds.xMin).toBeLessThan(0);
    expect(bounds.xMax).toBeGreaterThan(4);
    // Centered between the points.
    expect(vp!.centerX).toBeCloseTo(2);
  });

  it('includes circle extent', () => {
    const objects = [object('c', { kind: 'circle', center: { kind: 'point', x: 0, y: 0 }, radius: 10 })];
    const vp = fitToObjects(objects, SIZE)!;
    const bounds = worldBounds(vp, SIZE);
    expect(bounds.xMin).toBeLessThan(-10);
    expect(bounds.xMax).toBeGreaterThan(10);
  });

  it('enforces a minimum span for a single point', () => {
    const vp = fitToObjects([object('A', { kind: 'point', x: 5, y: 5 })], SIZE)!;
    const bounds = worldBounds(vp, SIZE);
    expect(bounds.xMax - bounds.xMin).toBeGreaterThanOrEqual(4);
    expect(vp.centerX).toBeCloseTo(5);
  });

  it('ignores hidden objects', () => {
    const shown = [object('A', { kind: 'point', x: 0, y: 0 }), object('B', { kind: 'point', x: 8, y: 0 })];
    const hidden = { ...object('C', { kind: 'point', x: 900, y: 0 }), hidden: true };
    expect(fitToObjects([...shown, hidden], SIZE)).toEqual(fitToObjects(shown, SIZE));
  });

  it('returns null when there is nothing fittable', () => {
    expect(fitToObjects([], SIZE)).toBeNull();
    expect(fitToObjects([object('n', 42)], SIZE)).toBeNull(); // numbers ignored
  });

  it('uses a uniform scale (circles stay round)', () => {
    // Wide object list on a square canvas: world-per-pixel must match on both axes.
    const objects = [
      object('A', { kind: 'point', x: -100, y: 0 }),
      object('B', { kind: 'point', x: 100, y: 0 }),
    ];
    const fitSize = { width: 800, height: 800 };
    const vp = fitToObjects(objects, fitSize)!;
    const bounds = worldBounds(vp, fitSize);
    expect((bounds.xMax - bounds.xMin) / fitSize.width).toBeCloseTo(
      (bounds.yMax - bounds.yMin) / fitSize.height,
    );
  });
});