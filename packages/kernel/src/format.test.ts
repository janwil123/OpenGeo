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
import { formatDisplay, formatMeasurement, segmentEndpointLabel } from './format.js';
import type { GeoObject } from './types.js';

function measurement(value: number, kind: 'length' | 'angle'): GeoObject {
  return {
    id: 'obj_1',
    label: 'm',
    kind: 'number',
    definition: 'm',
    rhs: 'm',
    deps: [],
    value,
    measurement: kind,
  };
}

describe('formatMeasurement', () => {
  it('rounds to two decimals, trimming trailing zeros', () => {
    expect(formatMeasurement(measurement(5, 'length'))).toBe('5');
    expect(formatMeasurement(measurement(2.5, 'length'))).toBe('2.5');
    expect(formatMeasurement(measurement(1 / 3, 'length'))).toBe('0.33');
    expect(formatMeasurement(measurement(45.678, 'angle'))).toBe('45.68°');
    expect(formatMeasurement(measurement(Math.sqrt(2), 'length'))).toBe('1.41');
  });

  it('passes non-finite values through', () => {
    expect(formatMeasurement(measurement(Infinity, 'length'))).toBe('Infinity');
  });

  it('renders a nonexistent measurement as an em dash', () => {
    // A measurement whose geometry does not exist (a missing intersection)
    // has no value — the UI shows an em dash instead of "null".
    const missing: GeoObject = { ...measurement(0, 'length'), value: null };
    expect(formatMeasurement(missing)).toBe('—');
  });
});

describe('formatDisplay', () => {
  it('keeps two decimals, trimming trailing zeros', () => {
    expect(formatDisplay(1 / 3)).toBe('0.33');
    expect(formatDisplay(0.1234)).toBe('0.12');
    expect(formatDisplay(2)).toBe('2');
    expect(formatDisplay(2.5)).toBe('2.5');
  });
});

describe('segmentEndpointLabel', () => {
  const segment = (deps: string[], label: string): GeoObject => ({
    id: 'obj_1',
    label,
    kind: 'segment',
    definition: label,
    rhs: label,
    deps,
    value: {
      kind: 'segment',
      p1: { kind: 'point', x: 0, y: 0 },
      p2: { kind: 'point', x: 1, y: 1 },
    },
  });

  it('joins the endpoint labels when the segment has two deps', () => {
    expect(segmentEndpointLabel(segment(['A', 'B'], 's'))).toBe('AB');
  });

  it('falls back to the segment label otherwise', () => {
    expect(segmentEndpointLabel(segment([], 's'))).toBe('s');
    expect(segmentEndpointLabel(segment(['A'], 's'))).toBe('s');
  });
});