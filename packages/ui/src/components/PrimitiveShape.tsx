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

/** How the renderer's primitives are drawn in SVG, on the canvas and in the gallery. */

import type { CSSProperties } from 'react';
import type { LineStyle } from 'kernel';
import { svgLineStyle, type Primitive } from 'renderer';
import { LabelMath } from './LabelMath';

/** The line style for a group of shapes; `--drawing` is for filled dots. */
export function drawingStyle(style: LineStyle): CSSProperties {
  const css = svgLineStyle(style);
  return { ...css, '--drawing': css.stroke } as CSSProperties;
}

export function pointsAttr(points: { x: number; y: number }[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

export function PrimitiveShape({ primitive }: { primitive: Primitive }) {
  switch (primitive.type) {
    case 'segment':
      return (
        <line
          className="shape"
          x1={primitive.a.x}
          y1={primitive.a.y}
          x2={primitive.b.x}
          y2={primitive.b.y}
        />
      );
    case 'polyline':
      return <polyline className="shape" points={pointsAttr(primitive.points)} fill="none" />;
    case 'polygon':
      // A filled area mark — the measured polygon's region.
      return <polygon className="shape area-fill" points={pointsAttr(primitive.points)} />;
    case 'circle':
      return (
        <circle
          className={primitive.filled ? 'shape area-fill' : 'shape'}
          cx={primitive.center.x}
          cy={primitive.center.y}
          r={primitive.radius}
          fill={primitive.filled ? undefined : 'none'}
        />
      );
    case 'dot':
      return (
        <circle
          className="shape dot"
          cx={primitive.center.x}
          cy={primitive.center.y}
          r={primitive.radius}
        />
      );
    case 'label':
      if (primitive.runs) {
        return <LabelMath runs={primitive.runs} {...primitive.position} />;
      }
      return (
        <text
          className="object-label"
          x={primitive.position.x}
          y={primitive.position.y}
          textAnchor="middle"
        >
          {primitive.text}
        </text>
      );
  }
}
