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
 * Human-readable rendering of kernel values, used by the UI (and handy in
 * tests). Formatting is pure and never throws on unexpected input.
 */

import { equals } from './numeric.js';
import { isCircle, isLine, isPoint, isSegment } from './geometry.js';
import type { Circle2, FunctionValue, Line2, Point2, Segment2 } from './types.js';

/** Format a number for display, trimming floating-point noise. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) return String(value);
  return String(parseFloat(value.toPrecision(12)));
}

function formatPoint(p: Point2): string {
  return `(${formatNumber(p.x)}, ${formatNumber(p.y)})`;
}

function formatCoefficient(coefficient: number, variable: string, isFirst: boolean): string {
  const abs = Math.abs(coefficient);
  const magnitude = equals(abs, 1) ? '' : formatNumber(abs);
  let sign: string;
  if (isFirst) {
    sign = coefficient < 0 ? '-' : '';
  } else {
    sign = coefficient < 0 ? '- ' : '+ ';
  }
  return `${sign}${magnitude}${variable}`;
}

/** Render a line as `a·x + b·y = c`, omitting zero terms. */
export function formatLine(l: Line2): string {
  const terms: string[] = [];
  if (!equals(l.a, 0)) terms.push(formatCoefficient(l.a, 'x', terms.length === 0));
  if (!equals(l.b, 0)) terms.push(formatCoefficient(l.b, 'y', terms.length === 0));
  const left = terms.length > 0 ? terms.join(' ') : '0';
  return `${left} = ${formatNumber(l.c)}`;
}

function formatSegment(s: Segment2): string {
  return `Segment(${formatPoint(s.p1)}, ${formatPoint(s.p2)})`;
}

function formatCircle(c: Circle2): string {
  return `Circle(${formatPoint(c.center)}, r = ${formatNumber(c.radius)})`;
}

/**
 * Render any kernel object value. `label` is used for function objects
 * (e.g. `f(x) = x^2`).
 */
export function formatValue(value: unknown, label?: string): string {
  if (isPoint(value)) return formatPoint(value);
  if (isLine(value)) return formatLine(value);
  if (isSegment(value)) return formatSegment(value);
  if (isCircle(value)) return formatCircle(value);
  if (typeof value === 'number') return formatNumber(value);
  if (Array.isArray(value) && value.every(isPoint)) {
    if (value.length === 0) return '∅';
    return `{${value.map(formatPoint).join(', ')}}`;
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    (value as { kind?: unknown }).kind === 'function'
  ) {
    const fn = value as FunctionValue;
    return `${label ?? 'f'}(${fn.variable}) = ${fn.expression}`;
  }
  return String(value);
}