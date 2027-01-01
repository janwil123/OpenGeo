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

import { ANGLE_RADIUS, isPoint } from 'kernel';
import type { AngleLabel, AngleMarkStyle, GeoObject, Point2 } from 'kernel';
import { labelRuns, plainText } from './labelText.js';
import { LINE_WIDTH_FORMS } from './lineStyle.js';

/**
 * How a right angle is marked: with a small square, or with an arc and a
 * dot inside it (usual in German-speaking countries, among others).
 */
export type RightAngleStyle = 'square' | 'arc-dot';

/** Distance of a label outside the arc from it. */
const ANGLE_LABEL_GAP_PX = 14;
/** Radius from which there is room for the label inside the arc. */
const LABEL_INSIDE_RADIUS_PX = { short: 54, long: 70 };
/** Turn below which there is no room for a label between the arms. */
const LABEL_INSIDE_SWEEP = (25 * Math.PI) / 180;
/** Side of the right-angle square, relative to the arc's radius. */
const RIGHT_ANGLE_SQUARE_RATIO = 14 / 26;
/** Radius of the dot in the arc-and-dot mark; it sits halfway to the arc. */
export const RIGHT_ANGLE_DOT_RADIUS_PX = 2.5;

/** Ticks reach this far to either side of the arc. */
const TICK_HALF_LENGTH_PX = 5;
/** In a narrow angle the arc moves out to make room for ticks, up to here. */
const TICKED_ARC_MAX_RADIUS_PX = 2 * ANGLE_RADIUS.default;
/** Space between two arcs or ticks. */
const MARK_GAP_PX = 2.5;

/** Where the offset of a label that the user drags is measured from. */
export const DRAGGED_LABEL_DISTANCE_PX = ANGLE_RADIUS.default + ANGLE_LABEL_GAP_PX;

/** Deviation from 90 (degrees) that is only floating-point noise. */
const RIGHT_ANGLE_TOLERANCE = 1e-6;

/** An angle's style with the defaults filled in, which depend on the angle. */
export interface ShownAngleStyle {
  isRight: boolean;
  label: Exclude<AngleLabel, 'auto'>;
  /** `right-angle` is the symbol chosen with {@link RightAngleStyle}. */
  mark: Exclude<AngleMarkStyle, 'auto'> | 'right-angle';
}

/** What an angle that is or is not right shows unless told otherwise. */
export function defaultAngleStyle(isRight: boolean): Pick<ShownAngleStyle, 'label' | 'mark'> {
  return isRight ? { label: 'none', mark: 'right-angle' } : { label: 'value', mark: 'arc' };
}

export function shownAngleStyle(object: GeoObject): ShownAngleStyle {
  const isRight =
    typeof object.value === 'number' && Math.abs(object.value - 90) < RIGHT_ANGLE_TOLERANCE;
  const { label = 'auto', mark = 'auto' } = object.angleStyle ?? {};
  const byDefault = defaultAngleStyle(isRight);
  return {
    isRight,
    label: label === 'auto' ? byDefault.label : label,
    mark: mark === 'auto' ? byDefault.mark : mark,
  };
}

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
  /** Marked with the right-angle symbol, whose arc is `arcs[0]`. */
  hasRightAngleSymbol: boolean;
  /** Side (px) of that symbol's square. */
  squareSide: number;
  /** Radii (px) of the arcs. */
  arcs: number[];
  /** Directions (radians, y up) of the ticks across the arc. */
  ticks: number[];
  /** Radii (px) between which a tick runs. */
  tickSpan: [number, number];
  /**
   * Distance of the label from the vertex: a radius (px) that scales with the
   * drawing, plus a gap (px) that, like the text, does not. A label that
   * the user has dragged is placed relative to a fixed distance, so that it
   * stays put when the arc grows.
   */
  labelRadius: number;
  labelGap: number;
  /** What to write. */
  label: 'value' | 'name' | 'text' | null;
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
  const sweep = Math.abs(turn);
  const start = forward ? direction1 : direction2;
  const { label, mark } = shownAngleStyle(object);
  const { text = '', radius = ANGLE_RADIUS.default } = object.angleStyle ?? {};
  const hasRightAngleSymbol = mark === 'right-angle';

  const count = mark.startsWith('double') ? 2 : mark.startsWith('triple') ? 3 : 1;
  const spacing = LINE_WIDTH_FORMS[object.lineStyle?.width ?? 'normal'].px + MARK_GAP_PX;
  const indices = Array.from({ length: count }, (_, i) => i);
  const isTicked = mark.endsWith('tick');
  const tickedRadius = Math.min(
    Math.max(radius, ((count + 1) * spacing) / sweep),
    Math.max(radius, TICKED_ARC_MAX_RADIUS_PX),
  );
  const arcs = isTicked ? [tickedRadius] : indices.map((i) => radius + i * spacing);
  // Ticks sit around the bisector, closer together in a narrow angle.
  const step = Math.min(spacing / tickedRadius, sweep / (count + 1));
  const ticks = isTicked
    ? indices.map((i) => start + sweep / 2 + (i - (count - 1) / 2) * step)
    : [];

  const outerRadius = isTicked ? tickedRadius + TICK_HALF_LENGTH_PX : arcs[arcs.length - 1];
  const innerRadius = isTicked ? tickedRadius - TICK_HALF_LENGTH_PX : radius;
  const isShort =
    label === 'name' ||
    (label === 'text' && plainText(labelRuns(text)).length <= 3);
  const isLabelInside =
    !hasRightAngleSymbol &&
    sweep >= LABEL_INSIDE_SWEEP &&
    innerRadius >= (isShort ? LABEL_INSIDE_RADIUS_PX.short : LABEL_INSIDE_RADIUS_PX.long);
  const [labelRadius, labelGap] = object.labelOffset
    ? [ANGLE_RADIUS.default, ANGLE_LABEL_GAP_PX]
    : isLabelInside
      ? [Math.max(40, 0.6 * innerRadius), 0]
      : [outerRadius, ANGLE_LABEL_GAP_PX];

  return {
    vertex,
    labels: forward ? [label1, vertexLabel, label2] : [label2, vertexLabel, label1],
    start,
    sweep,
    hasRightAngleSymbol,
    squareSide: radius * RIGHT_ANGLE_SQUARE_RATIO,
    arcs,
    ticks,
    tickSpan: [tickedRadius - TICK_HALF_LENGTH_PX, tickedRadius + TICK_HALF_LENGTH_PX],
    labelRadius,
    labelGap,
    label: label === 'none' ? null : label,
  };
}
