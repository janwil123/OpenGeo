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
 * What the kernel's named line styles look like, on the canvas and in the
 * tkz-euclide export. The colors are LaTeX's own (xcolor), so that the
 * exported code reads `color=teal`; the CSS values are the same colors.
 */

import { defaultLineColor } from 'kernel';
import type { GeoObject, LineColor, LineDash, LineStyle, LineWidth } from 'kernel';

export const LINE_COLOR_FORMS: Record<LineColor, { css: string; tex: string }> = {
  black: { css: '#000000', tex: 'black' },
  gray: { css: '#808080', tex: 'gray' },
  red: { css: '#ff0000', tex: 'red' },
  orange: { css: '#ff8000', tex: 'orange' },
  green: { css: '#008000', tex: 'green!50!black' },
  teal: { css: '#008080', tex: 'teal' },
  blue: { css: '#0000ff', tex: 'blue' },
  violet: { css: '#800080', tex: 'violet' },
};

/**
 * `px` on the canvas and `pt` in the export, where normal is tkz-euclide's
 * own width.
 * `stretch` lengthens the dashes and gaps of thick lines, which would
 * otherwise all look alike.
 */
export const LINE_WIDTH_FORMS: Record<LineWidth, { px: number; pt: number; stretch: number }> = {
  thin: { px: 1, pt: 0.1, stretch: 1 },
  normal: { px: 2, pt: 0.2, stretch: 1 },
  thick: { px: 3.5, pt: 0.6, stretch: 1.5 },
  'very-thick': { px: 5, pt: 1, stretch: 2 },
};

/**
 * Dash patterns: an SVG dash array in px and TikZ's lengths in pt, for a
 * line of the given width, and TikZ's name for the unstretched pattern.
 */
const LINE_DASH_FORMS: Record<
  Exclude<LineDash, 'solid'>,
  {
    px: (width: number, stretch: number) => number[];
    pt: (width: number, stretch: number) => number[];
    tex: string;
  }
> = {
  dashed: { px: (_, k) => [6 * k, 5 * k], pt: (_, k) => [3 * k, 3 * k], tex: 'dashed' },
  dotted: { px: (w, k) => [w, 4 * k], pt: (w, k) => [w, 2 * k], tex: 'dotted' },
  'dash-dotted': {
    px: (w, k) => [6 * k, 4 * k, w, 4 * k],
    pt: (w, k) => [3 * k, 2 * k, w, 2 * k],
    tex: 'dash dot',
  },
};

/** The line style as SVG properties. */
export function svgLineStyle({ dash = 'solid', width = 'normal', color = 'black' }: LineStyle): {
  stroke: string;
  strokeWidth: number;
  strokeDasharray: string | undefined;
} {
  const { px, stretch } = LINE_WIDTH_FORMS[width];
  return {
    stroke: LINE_COLOR_FORMS[color].css,
    strokeWidth: px,
    strokeDasharray: dash === 'solid' ? undefined : LINE_DASH_FORMS[dash].px(px, stretch).join(' '),
  };
}

/**
 * The object's line style as tkz-euclide options after the `first` ones:
 * `[dashed,color=red]`, or '' when there are none.
 */
export function tkzLineOptions(object: GeoObject, ...first: string[]): string {
  const defaultColor = defaultLineColor(object);
  const { color = defaultColor, dash = 'solid', width = 'normal' } = object.lineStyle ?? {};
  const options = [...first];
  const { pt, stretch } = LINE_WIDTH_FORMS[width];
  if (dash !== 'solid') {
    const form = LINE_DASH_FORMS[dash];
    const pattern = form.pt(pt, stretch).map((length, i) => `${i % 2 === 0 ? 'on' : 'off'} ${length}pt`);
    options.push(stretch === 1 ? form.tex : `dash pattern=${pattern.join(' ')}`);
  }
  if (width !== 'normal') options.push(`line width=${pt}pt`);
  if (color !== defaultColor) options.push(`color=${LINE_COLOR_FORMS[color].tex}`);
  return options.length > 0 ? `[${options.join(',')}]` : '';
}
