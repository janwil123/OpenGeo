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
import type { Circle2, FunctionValue, GeoObject, Line2, Point2, Segment2 } from './types.js';

/** Format a number for display, trimming floating-point noise. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) return String(value);
  return String(parseFloat(value.toPrecision(12)));
}

/**
 * Decimal places kept when a number is shown to the user (coordinates,
 * radii, computed values, …). Two decimals keep the readouts scannable;
 * full `formatNumber` precision (12 significant digits) is meant for
 * serialization round-trips and exports — never for reading.
 */
const DEFAULT_DISPLAY_DECIMALS = 2;

/**
 * Format a number for human display: rounded to a fixed number of decimal
 * places with trailing zeros trimmed. Used for anything the user reads on
 * screen (unlike `formatNumber`, which preserves serialization precision).
 * 
 * @param value - The number to format
 * @param decimals - Number of decimal places (defaults to 2)
 */
export function formatDisplay(value: number, decimals: number = DEFAULT_DISPLAY_DECIMALS): string {
  if (!Number.isFinite(value)) return String(value);
  return String(parseFloat(value.toFixed(decimals)));
}

function formatPoint(p: Point2, decimals: number = DEFAULT_DISPLAY_DECIMALS): string {
  return `(${formatDisplay(p.x, decimals)}, ${formatDisplay(p.y, decimals)})`;
}

function formatCoefficient(coefficient: number, variable: string, isFirst: boolean, decimals: number = DEFAULT_DISPLAY_DECIMALS): string {
  const abs = Math.abs(coefficient);
  const magnitude = equals(abs, 1) ? '' : formatDisplay(abs, decimals);
  let sign: string;
  if (isFirst) {
    sign = coefficient < 0 ? '-' : '';
  } else {
    sign = coefficient < 0 ? '- ' : '+ ';
  }
  return `${sign}${magnitude}${variable}`;
}

/** Render a line as `a·x + b·y = c`, omitting zero terms. */
export function formatLine(l: Line2, decimals: number = DEFAULT_DISPLAY_DECIMALS): string {
  const terms: string[] = [];
  if (!equals(l.a, 0)) terms.push(formatCoefficient(l.a, 'x', terms.length === 0, decimals));
  if (!equals(l.b, 0)) terms.push(formatCoefficient(l.b, 'y', terms.length === 0, decimals));
  const left = terms.length > 0 ? terms.join(' ') : '0';
  return `${left} = ${formatDisplay(l.c, decimals)}`;
}

function formatSegment(s: Segment2, decimals: number = DEFAULT_DISPLAY_DECIMALS): string {
  return `Segment(${formatPoint(s.p1, decimals)}, ${formatPoint(s.p2, decimals)})`;
}

function formatCircle(c: Circle2, decimals: number = DEFAULT_DISPLAY_DECIMALS): string {
  return `Circle(${formatPoint(c.center, decimals)}, r = ${formatDisplay(c.radius, decimals)})`;
}

/**
 * Render any kernel object value. `label` is used for function objects
 * (e.g. `f(x) = x^2`).
 * 
 * @param value - The value to format
 * @param label - Optional label for function objects
 * @param decimals - Number of decimal places (defaults to 2)
 */
export function formatValue(value: unknown, label?: string, decimals: number = DEFAULT_DISPLAY_DECIMALS): string {
  if (isPoint(value)) return formatPoint(value, decimals);
  if (isLine(value)) return formatLine(value, decimals);
  if (isSegment(value)) return formatSegment(value, decimals);
  if (isCircle(value)) return formatCircle(value, decimals);
  if (typeof value === 'number') return formatDisplay(value, decimals);
  if (Array.isArray(value) && value.every(isPoint)) {
    if (value.length === 0) return '∅';
    return `{${value.map((p) => formatPoint(p, decimals)).join(', ')}}`;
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

/**
 * Decimal places kept when a measurement (length/angle) is shown to the
 * user. Lengths and angles are read at a glance, so two decimals suffice —
 * the same precision as any other displayed number (see `formatDisplay`).
 */
const DEFAULT_MEASUREMENT_DECIMALS = 2;

/**
 * Render a measurement object's value for display: a plain number for
 * lengths and areas, a degree-signed number for angles (`45°`), rounded to
 * a couple of decimals — measurement values are read at a glance.
 *
 * @param object - The measurement object to format
 * @param decimals - Number of decimal places (defaults to 2)
 */
export function formatMeasurement(object: GeoObject, decimals: number = DEFAULT_MEASUREMENT_DECIMALS): string {
  // A nonexistent measurement (its geometry does not exist) has no value.
  if (object.value === null) return '—';
  let value: string;
  if (typeof object.value !== 'number' || !Number.isFinite(object.value)) {
    value = String(object.value);
  } else {
    value = String(parseFloat(object.value.toFixed(decimals)));
  }
  return object.measurement === 'angle' ? `${value}°` : value;
}

/**
 * The endpoint notation of a segment used in length marks (`|AB| = …`):
 * the two endpoint labels when the segment is built from labelled points
 * (its deps), otherwise the segment's own label — a segment built from
 * anonymous points has no endpoint labels to show.
 */
export function segmentEndpointLabel(segment: GeoObject): string {
  return segment.deps.length === 2 ? segment.deps.join('') : segment.label;
}