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

import { useMemo } from 'react';
import type { LabelRun } from 'renderer';

/** The same font as the `.object-label` class. */
const FONT_PX = 13;
const FONT = `600 ${FONT_PX}px system-ui, sans-serif`;
const SCRIPT_SCALE = 0.75;
const FRACTION_SCALE = 0.85;

const measuring = document.createElement('canvas').getContext('2d');

function widthOf(text: string, size: number): number {
  if (!measuring) return text.length * 7 * (size / FONT_PX);
  measuring.font = FONT;
  return measuring.measureText(text).width * (size / FONT_PX);
}

interface Layout {
  texts: { text: string; x: number; y: number; size: number }[];
  bars: { x1: number; x2: number; y: number }[];
  width: number;
}

/** Place the pieces side by side, from `x` on, on the baseline `y`. */
function layOut(runs: LabelRun[], x: number, y: number, size: number): Layout {
  const layout: Layout = { texts: [], bars: [], width: 0 };
  const include = (part: Layout) => {
    layout.texts.push(...part.texts);
    layout.bars.push(...part.bars);
  };
  for (const { text, script, fraction } of runs) {
    const left = x + layout.width;
    if (fraction) {
      const inner = size * FRACTION_SCALE;
      const bar = y - size * 0.35;
      const over = layOut(fraction.over, 0, bar - 3, inner);
      const under = layOut(fraction.under, 0, bar + 2 + inner * 0.8, inner);
      const width = Math.max(over.width, under.width) + 4;
      for (const part of [over, under]) {
        const shift = left + 1 + (width - part.width) / 2;
        include({ ...part, texts: part.texts.map((piece) => ({ ...piece, x: piece.x + shift })) });
      }
      layout.bars.push({ x1: left + 1, x2: left + 1 + width, y: bar });
      layout.width += width + 2;
    } else {
      const scale = script ? SCRIPT_SCALE : 1;
      const shift = script === 'sub' ? size * 0.3 : script === 'sup' ? -size * 0.4 : 0;
      layout.texts.push({ text, x: left, y: y + shift, size: size * scale });
      layout.width += widthOf(text, size * scale);
    }
  }
  return layout;
}

/** A label with subscripts, superscripts or fractions, centered on `x`. */
export function LabelMath({ runs, x, y }: { runs: LabelRun[]; x: number; y: number }) {
  const { texts, bars, width } = useMemo(() => layOut(runs, 0, 0, FONT_PX), [runs]);
  // All the white outlines first: one must not cover the piece next to it.
  return (
    <g className="label-math" transform={`translate(${x - width / 2} ${y})`}>
      {['label-outline', 'label-ink'].map((layer) => (
        <g key={layer} className={layer}>
          {bars.map((bar, i) => (
            <line key={`bar${i}`} x1={bar.x1} x2={bar.x2} y1={bar.y} y2={bar.y} />
          ))}
          {texts.map((piece, i) => (
            <text key={i} className="object-label" x={piece.x} y={piece.y} style={{ fontSize: piece.size }}>
              {piece.text}
            </text>
          ))}
        </g>
      ))}
    </g>
  );
}
