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
import { EPSILON, almostZero, clamp, equals } from './numeric.js';

describe('numeric', () => {
  it('treats exactly equal values as equal', () => {
    expect(equals(1, 1)).toBe(true);
    expect(equals(-2.5, -2.5)).toBe(true);
    expect(equals(0, 0)).toBe(true);
  });

  it('treats values within epsilon as equal', () => {
    expect(equals(1, 1 + 1e-12)).toBe(true);
    expect(equals(0.1 + 0.2, 0.3)).toBe(true); // classic float noise
    expect(equals(1e10, 1e10 + 1)).toBe(false); // eps is absolute, not relative
  });

  it('distinguishes clearly different values', () => {
    expect(equals(1, 1.001)).toBe(false);
    expect(equals(0, 1e-6)).toBe(false);
  });

  it('handles non-finite values', () => {
    expect(equals(NaN, NaN)).toBe(false);
    expect(equals(Infinity, Infinity)).toBe(true); // a === b short-circuit
    expect(equals(Infinity, 1)).toBe(false);
    expect(equals(NaN, 1)).toBe(false);
  });

  it('respects a custom epsilon', () => {
    expect(equals(1, 1.05, 0.1)).toBe(true);
    expect(equals(1, 1.05, 0.01)).toBe(false);
  });

  describe('almostZero', () => {
    it('detects values indistinguishable from zero', () => {
      expect(almostZero(0)).toBe(true);
      expect(almostZero(1e-12)).toBe(true);
      expect(almostZero(1e-6)).toBe(false);
    });
  });

  describe('clamp', () => {
    it('clamps to the inclusive range', () => {
      expect(clamp(5, 0, 10)).toBe(5);
      expect(clamp(-1, 0, 10)).toBe(0);
      expect(clamp(11, 0, 10)).toBe(10);
      expect(clamp(0, 0, 10)).toBe(0);
      expect(clamp(10, 0, 10)).toBe(10);
    });
  });

  it('exports a sane default epsilon', () => {
    expect(EPSILON).toBeGreaterThan(0);
    expect(EPSILON).toBeLessThan(1e-6);
  });
});