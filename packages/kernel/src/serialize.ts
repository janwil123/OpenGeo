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
 * Saving and loading constructions in the project's native file format.
 *
 * The format is deliberately simple and human-readable: every non-comment
 * line is a kernel definition command (`A = Point(1, 2)`,
 * `M = Midpoint(A, B)`, `f(x) = x^2`, `g(x) = Derivative(f)`, ...). A file is therefore a construction script that can be
 * read, edited and replayed with {@link loadConstruction} — or by hand
 * through the input bar.
 *
 * Two details make the round trip faithful:
 * - Free points are serialized from their *current* coordinates (dragging
 *   updates the value but not the stored definition), with an explicit
 *   `Label = Point(x, y)` so auto-labels survive. Sliders are serialized
 *   from their *current* value the same way (`Label = Slider(v, min, max,
 *   step)`), so a dragged slider survives save/load.
 * - Everything else (dependent points, lines, circles, functions, CAS
 *   objects, numbers) is written as its stored definition, always with its
 *   label: an auto label derived again on replay could be a different one.
 *
 * Objects are written in creation order, but after the ones they depend on.
 *
 * `# format 2` marks the order of `Intersection(a, b)[n]` points (see
 * geometry.ts). Files without it number them by their angle on the circle;
 * {@link loadConstruction} converts those.
 *
 * Labels the user has dragged away from their default position are stored
 * as `# labelOffset <label> <dx> <dy>` directive lines after the object's
 * definition (screen-pixel offsets); see {@link parseLabelOffsets}. Canvas
 * formula boxes get a `# textAnchor <label> <x> <y>` directive the same way
 * (world coordinates); see {@link parseTextAnchors}. Line styles are
 * `# style <label> <type> <width> <color>` lines; see {@link parseLineStyles}.
 * How measured angles are shown is an `# angleStyle <label> <words>` line; see
 * {@link parseAngleStyles}.
 */

import { formatNumber } from './format.js';
import { isCircle } from './geometry.js';
import { inDependencyOrder } from './graph.js';
import { Kernel } from './kernel.js';
import { parseDefinition } from './parser.js';
import {
  ANGLE_LABELS,
  ANGLE_MARKS,
  LINE_COLORS,
  LINE_DASHES,
  LINE_WIDTHS,
  hasLineStyle,
} from './types.js';
import type { AngleStyle, FunctionValue, GeoObject, LineStyle, Point2 } from './types.js';

/** Header written at the top of every saved file. */
const FILE_HEADER = [
  '# OpenGeo — construction file',
  '# One definition per line; lines starting with # are comments.',
  '# Reload with loadConstruction(kernel, text) or the Open button.',
  '# format 2',
].join('\n');

/**
 * Serialize the kernel's objects into the native construction format.
 * The result can be stored in a `.geo` file and reloaded losslessly.
 * Objects whose label the user has dragged away from its default spot get
 * a `# labelOffset …` directive line after their definition, formula boxes
 * get a `# textAnchor …` directive, and hidden objects get a
 * `# hidden <label>` directive (see {@link parseLabelOffsets},
 * {@link parseTextAnchors} and {@link parseHidden}).
 */
export function serializeConstruction(kernel: Kernel): string {
  const lines: string[] = [];
  for (const object of inDependencyOrder(kernel.listObjects())) {
    lines.push(definitionFor(object));
    if (object.labelOffset) {
      lines.push(
        `# labelOffset ${object.label} ${formatNumber(object.labelOffset.dx)} ${formatNumber(object.labelOffset.dy)}`,
      );
    }
    if (object.textAnchor) {
      lines.push(
        `# textAnchor ${object.label} ${formatNumber(object.textAnchor.x)} ${formatNumber(object.textAnchor.y)}`,
      );
    }
    if (object.hidden) {
      lines.push(`# hidden ${object.label}`);
    }
    if (object.lineStyle) {
      const { dash, width, color } = object.lineStyle;
      lines.push(['# style', object.label, dash, width, color].filter(Boolean).join(' '));
    }
    if (object.angleStyle) {
      const { label, text, mark, radius } = object.angleStyle;
      const words = [label === 'text' ? undefined : label, mark, radius].filter(Boolean);
      if (words.length > 0) lines.push(['# angleStyle', object.label, ...words].join(' '));
      if (text !== undefined) lines.push(`# angleText ${object.label} ${text.trim()}`);
    }
  }
  return [FILE_HEADER, ...lines, ''].join('\n');
}

/**
 * The definition line for one object. Free points use their current
 * coordinates (an explicit assignment, so the label is preserved even for
 * auto-labeled bare expressions); sliders use their current value (the
 * dragged position survives save/load, like a free point's); everything
 * else keeps its stored definition, which replay re-executes against the
 * already-recreated dependencies.
 */
function definitionFor(object: GeoObject): string {
  if (object.kind === 'point' && object.deps.length === 0) {
    const p = object.value as Point2;
    return `${object.label} = Point(${formatNumber(p.x)}, ${formatNumber(p.y)})`;
  }
  if (object.slider) {
    const { min, max, step } = object.slider;
    const value = object.value as number;
    return `${object.label} = Slider(${formatNumber(value)}, ${formatNumber(min)}, ${formatNumber(max)}, ${formatNumber(step)})`;
  }
  // Definitions never contain newlines in practice; collapse whitespace
  // defensively so one object always occupies exactly one line.
  return labelledDefinition(object).replace(/\s*\n\s*/g, ' ');
}

/**
 * The definition as the user wrote it, with the object's label — or, should
 * that text not reproduce the object, one built from the expression that the
 * kernel evaluates.
 */
function labelledDefinition(object: GeoObject): string {
  const { definition, label, rhs } = object;
  const parsed = parseDefinition(definition);
  if (parsed.rhs === rhs && parsed.label === label) return definition;
  if (parsed.rhs === rhs && parsed.label === null) return `${label} = ${definition}`;
  if (object.kind === 'function') {
    return `${label}(${(object.value as FunctionValue).variable}) = ${rhs}`;
  }
  return `${label} = ${rhs}`;
}

/**
 * Split a construction file into definition lines: blank lines and `#`
 * comments are skipped, `\r\n` line endings are handled. Label-offset
 * directives are `#` lines too, so they are skipped here as well and
 * picked up separately by {@link parseLabelOffsets}.
 */
export function parseConstruction(text: string): string[] {
  const definitions: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    definitions.push(line);
  }
  return definitions;
}

/** Matches a label-offset directive: `# labelOffset <label> <dx> <dy>`. */
const LABEL_OFFSET_PATTERN =
  /^#\s*labelOffset\s+([A-Za-z_\u0391-\u03A9\u03B1-\u03C9][A-Za-z0-9_\u0391-\u03A9\u03B1-\u03C9]*)\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*$/;

/** A parsed `# labelOffset …` directive. */
export interface LabelOffsetDirective {
  label: string;
  dx: number;
  dy: number;
}

/**
 * All label-offset directives in a construction file, in order. Directives
 * are comment lines the loader understands; any other `#` line stays a free
 * comment, and loaders that do not know the directive skip the line
 * gracefully (old files load unchanged).
 */
export function parseLabelOffsets(text: string): LabelOffsetDirective[] {
  const directives: LabelOffsetDirective[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const match = LABEL_OFFSET_PATTERN.exec(raw.trim());
    if (!match) continue;
    directives.push({ label: match[1], dx: Number(match[2]), dy: Number(match[3]) });
  }
  return directives;
}

/** Matches a text-anchor directive: `# textAnchor <label> <x> <y>`. */
const TEXT_ANCHOR_PATTERN =
  /^#\s*textAnchor\s+([A-Za-z_\u0391-\u03A9\u03B1-\u03C9][A-Za-z0-9_\u0391-\u03A9\u03B1-\u03C9]*)\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*$/;

/** A parsed `# textAnchor …` directive. */
export interface TextAnchorDirective {
  label: string;
  x: number;
  y: number;
}

/**
 * All text-anchor directives in a construction file, in order. Like the
 * label-offset directives, these are comment lines the loader understands;
 * any other `#` line stays a free comment, and loaders that do not know the
 * directive skip the line gracefully (old files load unchanged).
 */
export function parseTextAnchors(text: string): TextAnchorDirective[] {
  const directives: TextAnchorDirective[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const match = TEXT_ANCHOR_PATTERN.exec(raw.trim());
    if (!match) continue;
    directives.push({ label: match[1], x: Number(match[2]), y: Number(match[3]) });
  }
  return directives;
}

/** Matches a hidden directive: `# hidden <label>`. */
const HIDDEN_PATTERN =
  /^#\s*hidden\s+([A-Za-z_\u0391-\u03A9\u03B1-\u03C9][A-Za-z0-9_\u0391-\u03A9\u03B1-\u03C9]*)\s*$/;

/**
 * All labels marked hidden by `# hidden <label>` directives, in order.
 * Like the label-offset directives, these are comment lines the loader
 * understands; other loaders skip them gracefully.
 */
export function parseHidden(text: string): string[] {
  const labels: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const match = HIDDEN_PATTERN.exec(raw.trim());
    if (match) labels.push(match[1]);
  }
  return labels;
}

/** A parsed `# style …` directive. */
export interface LineStyleDirective {
  label: string;
  style: LineStyle;
}

/**
 * All line styles in a construction file, in order: `# style <label>` and
 * then a line type, width and/or color, e.g. `# style s dashed thick red`.
 * Other words are ignored, as is a line without any (it is a comment).
 */
export function parseLineStyles(text: string): LineStyleDirective[] {
  const directives: LineStyleDirective[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const match = /^#\s*style\s+(\S+)\s+(.+)$/.exec(raw.trim());
    if (!match) continue;
    const words = match[2].split(/\s+/);
    const dash = LINE_DASHES.find((name) => words.includes(name));
    const width = LINE_WIDTHS.find((name) => words.includes(name));
    const color = LINE_COLORS.find((name) => words.includes(name));
    if (dash || width || color) {
      directives.push({ label: match[1], style: { dash, width, color } });
    }
  }
  return directives;
}

/** A parsed `# angleStyle …` directive. */
export interface AngleStyleDirective {
  label: string;
  style: AngleStyle;
}

/**
 * All angle styles in a construction file, in order: `# angleStyle <label>`
 * and then what is written at the angle, its mark and/or its radius,
 * e.g. `# angleStyle α none double-arc 56`. Other words are ignored.
 * An angle's own text is the rest of an `# angleText <label> <text>` line.
 */
export function parseAngleStyles(text: string): AngleStyleDirective[] {
  const directives: AngleStyleDirective[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const own = /^#\s*angleText\s+(\S+)\s+(.+)$/.exec(raw.trim());
    if (own) directives.push({ label: own[1], style: { label: 'text', text: own[2] } });
    const match = /^#\s*angleStyle\s+(\S+)\s+(.+)$/.exec(raw.trim());
    if (!match) continue;
    const words = match[2].split(/\s+/);
    const label = ANGLE_LABELS.find((name) => words.includes(name));
    const mark = ANGLE_MARKS.find((name) => words.includes(name));
    const number = words.find((word) => /^\d+(\.\d+)?$/.test(word));
    const radius = number === undefined ? undefined : Number(number);
    if (label || mark || radius !== undefined) {
      directives.push({ label: match[1], style: { label, mark, radius } });
    }
  }
  return directives;
}

/** Apply the styles in a file to the objects that exist and can have one. */
function applyStyles(kernel: Kernel, text: string): void {
  const objects = new Map(kernel.listObjects().map((object) => [object.label, object]));
  for (const { label, style } of parseLineStyles(text)) {
    const object = objects.get(label);
    if (object && hasLineStyle(object)) kernel.setLineStyle(label, style);
  }
  for (const { label, style } of parseAngleStyles(text)) {
    if (objects.get(label)?.measurement === 'angle') kernel.setAngleStyle(label, style);
  }
}

/** The file's format version (1 when it has no `# format` line). */
function parseFormat(text: string): number {
  return Number(/^#\s*format\s+(\d+)\s*$/m.exec(text)?.[1] ?? 1);
}

/**
 * Format 1 numbered the points of `Intersection(a, b)[n]` by their angle on
 * the circle (the first one, for two circles), counting only points on the
 * segment. Returns the definition of the same point in today's numbering,
 * or null when it does not change. While the objects do not meet there is
 * nothing to compare, and the number stays.
 */
function convertIntersection(kernel: Kernel, object: GeoObject): string | null {
  const match = /^Intersection\s*\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)\s*\[\s*([12])\s*\]$/.exec(object.rhs);
  if (!match) return null;
  const [, a, b, n] = match;
  const circle = [a, b].map((label) => kernel.getObject(label).value).find(isCircle);
  if (!circle || object.deps.some((dep) => kernel.getObject(dep).value === null)) return null;

  const candidates = kernel.evaluate(`IntersectionCandidates(${a}, ${b})`) as (Point2 | null)[];
  const angle = (p: Point2) => Math.atan2(p.y - circle.center.y, p.x - circle.center.x);
  const byAngle = candidates.filter((p) => p !== null).sort((p, q) => angle(p) - angle(q));
  if (byAngle.length === 0) return null;
  const first = candidates.indexOf(byAngle[0]);
  const index = n === '1' ? first : 1 - first;
  return index === Number(n) - 1 ? null : `${object.label} = Intersection(${a}, ${b})[${index + 1}]`;
}

/**
 * Load a construction file into `kernel`, replacing its contents.
 *
 * The whole file is first validated on a scratch kernel, so a malformed
 * definition can never leave the target half-loaded. The replacement itself
 * runs inside a transaction: clear + all definitions form a single undo
 * step. Returns the number of definitions loaded.
 */
export function loadConstruction(kernel: Kernel, text: string): number {
  const definitions = parseConstruction(text);
  const offsets = parseLabelOffsets(text);
  const anchors = parseTextAnchors(text);
  const hidden = parseHidden(text);

  // Validate first (syntax, labels, geometry, dependency order, label
  // offsets, text anchors, hidden flags) without touching the target kernel.
  const scratch = new Kernel();
  const convert = parseFormat(text) < 2;
  for (const [i, definition] of definitions.entries()) {
    const object = scratch.define(definition, { allowDegenerate: true });
    // (A bare `Intersection(a, b)` has no number to convert.)
    const isIndexed = parseDefinition(definition).rhs === object.rhs;
    const converted = convert && isIndexed ? convertIntersection(scratch, object) : null;
    if (converted !== null) {
      scratch.update(object.id, converted);
      definitions[i] = converted;
    }
  }
  for (const offset of offsets) {
    scratch.setLabelOffset(offset.label, { dx: offset.dx, dy: offset.dy });
  }
  for (const anchor of anchors) {
    scratch.setTextAnchor(anchor.label, { x: anchor.x, y: anchor.y });
  }
  for (const label of hidden) {
    scratch.setHidden(label, true);
  }

  kernel.beginTransaction();
  kernel.clear();
  for (const definition of definitions) {
    kernel.define(definition, { allowDegenerate: true });
  }
  for (const offset of offsets) {
    kernel.setLabelOffset(offset.label, { dx: offset.dx, dy: offset.dy });
  }
  for (const anchor of anchors) {
    kernel.setTextAnchor(anchor.label, { x: anchor.x, y: anchor.y });
  }
  for (const label of hidden) {
    kernel.setHidden(label, true);
  }
  applyStyles(kernel, text);
  kernel.endTransaction();
  return definitions.length;
}