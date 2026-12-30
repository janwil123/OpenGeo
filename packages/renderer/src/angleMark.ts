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
 * The mark of an angle measurement, shared by the canvas (`scene.ts`) and
 * the tkz-euclide export (`tkz.ts`) so that both draw the same thing.
 */

import { isPoint } from 'kernel';
import type { GeoObject, Point2 } from 'kernel';

/**
 * How a right angle is marked: with a small square, or with an arc and a
 * dot inside it (usual in German-speaking countries, among others).
 */
export type RightAngleStyle = 'square' | 'arc-dot';

/** Sizes of the mark in canvas pixels. */
export const ANGLE_ARC_RADIUS_PX = 26;
/** Distance of the degree value from the arc. */
export const ANGLE_LABEL_GAP_PX = 14;
/** Side of the right-angle square. */
export const RIGHT_ANGLE_SQUARE_PX = 14;
/** Radius of the dot in the arc-and-dot mark; it sits halfway to the arc. */
export const RIGHT_ANGLE_DOT_RADIUS_PX = 2.5;

/** Deviation from 90 (degrees) that is only floating-point noise. */
const RIGHT_ANGLE_TOLERANCE = 1e-6;

export interface AngleMark {
  vertex: Point2;
  /**
   * Labels `[arm, vertex, arm]`, ordered so that the marked angle runs
   * counterclockwise from the first arm to the second.
   */
  labels: [string, string, string];
  /** Direction of the first arm (radians, y up). */
  start: number;
  /** Counterclockwise turn to the second arm, in [0, π]. */
  sweep: number;
  isRight: boolean;
}

/**
 * The mark of an `Angle(A, B, C)` measurement, or null when there is none
 * to draw: the points cannot be resolved, or the measurement or one of its
 * points is hidden or does not exist.
 */
export function angleMarkOf(
  object: GeoObject,
  byLabel: ReadonlyMap<string, GeoObject>,
): AngleMark | null {
  if (object.measurement !== 'angle' || object.hidden || typeof object.value !== 'number') {
    return null;
  }
  // deps are [arm, vertex, arm] — the argument order of `Angle(A, B, C)`.
  if (object.deps.length !== 3) return null;
  const points: Point2[] = [];
  for (const dep of object.deps) {
    const target = byLabel.get(dep);
    if (!target || target.hidden || !isPoint(target.value)) return null;
    points.push(target.value);
  }
  const [arm1, vertex, arm2] = points;
  const [label1, vertexLabel, label2] = object.deps;
  const direction1 = Math.atan2(arm1.y - vertex.y, arm1.x - vertex.x);
  const direction2 = Math.atan2(arm2.y - vertex.y, arm2.x - vertex.x);
  let turn = direction2 - direction1;
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  const forward = turn >= 0;
  return {
    vertex,
    labels: forward ? [label1, vertexLabel, label2] : [label2, vertexLabel, label1],
    start: forward ? direction1 : direction2,
    sweep: Math.abs(turn),
    isRight: Math.abs(object.value - 90) < RIGHT_ANGLE_TOLERANCE,
  };
}
