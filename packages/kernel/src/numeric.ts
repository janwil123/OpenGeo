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

/**
 * Numerical stability helpers.
 *
 * Per docs/architecture.md ("Numerical Stability"), all equality checks in
 * the kernel use an epsilon-based approach: |a - b| < epsilon.
 */

/** Default tolerance for floating-point comparisons. */
export const EPSILON = 1e-10;

/** Epsilon-based equality for two numbers. */
export function equals(a: number, b: number, epsilon: number = EPSILON): boolean {
  if (a === b) return true;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) < epsilon;
}

/** True if `value` is indistinguishable from zero within `epsilon`. */
export function almostZero(value: number, epsilon: number = EPSILON): boolean {
  return equals(value, 0, epsilon);
}

/** Clamp `value` to the inclusive range [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}