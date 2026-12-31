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

import { useCallback, useEffect, useRef } from 'react';
import {
  ANGLE_LABELS,
  ANGLE_MARKS,
  ANGLE_RADIUS,
  LINE_COLORS,
  LINE_DASHES,
  LINE_WIDTHS,
  type AngleMarkStyle,
  type GeoObject,
  type LineStyle,
} from 'kernel';
import { LINE_COLOR_FORMS, svgLineStyle } from 'renderer';
import { formatMeasurement } from '../format';
import { kernel } from '../kernelStore';
import './LineStyleControls.css';

/** A short sample of the object's line, for buttons. */
export function LineSample(style: LineStyle) {
  return (
    <svg viewBox="0 0 26 10" width="26" height="10" aria-hidden="true">
      <line
        x1="0"
        y1="5"
        x2="26"
        y2="5"
        {...svgLineStyle(style)}
      />
    </svg>
  );
}

/** A small angle with the given mark on its arc, for buttons. */
export function AngleSample({ mark = 'arc', line = {} }: { mark?: AngleMarkStyle; line?: LineStyle }) {
  const count = mark.startsWith('double') ? 2 : mark.startsWith('triple') ? 3 : 1;
  const isTicked = mark.endsWith('tick');
  const indices = Array.from({ length: count }, (_, i) => i);
  // The vertex is at (2, 16), the arms at 0° and 60°.
  const at = (radius: number, degrees: number): string => {
    const angle = (degrees * Math.PI) / 180;
    return `${2 + radius * Math.cos(angle)} ${16 - radius * Math.sin(angle)}`;
  };
  const arcs = (isTicked ? [0] : indices).map((i) => (isTicked ? 12 : 8 + 3 * i));
  const ticks = isTicked ? indices.map((i) => 30 + 14 * (i - (count - 1) / 2)) : [];
  return (
    <svg viewBox="0 0 22 18" width="22" height="18" fill="none" aria-hidden="true">
      <path d={`M ${at(17, 60)} L 2 16 L ${at(19, 0)}`} stroke="currentColor" strokeWidth="1" />
      <path
        d={[
          ...arcs.map((r) => `M ${at(r, 0)} A ${r} ${r} 0 0 0 ${at(r, 60)}`),
          ...ticks.map((degrees) => `M ${at(9, degrees)} L ${at(15, degrees)}`),
        ].join(' ')}
        stroke={LINE_COLOR_FORMS[line.color ?? 'black'].css}
        strokeWidth="1.4"
      />
    </svg>
  );
}

/** Pickers for a measured angle's label, mark and arc radius. */
function AngleStyleRows({ object }: { object: GeoObject }) {
  const {
    label: currentLabel = 'value',
    mark: currentMark = 'arc',
    radius = ANGLE_RADIUS.default,
  } = object.angleStyle ?? {};
  const sliding = useRef(false);
  const startSlide = () => {
    if (sliding.current) return;
    sliding.current = true;
    kernel.beginTransaction();
  };
  const endSlide = useCallback(() => {
    if (!sliding.current) return;
    sliding.current = false;
    kernel.endTransaction();
  }, []);
  // The menu may close during a slide; an open transaction would block undo.
  useEffect(() => endSlide, [endSlide]);
  const labelTexts = { value: formatMeasurement(object), name: object.label, none: 'no label' };
  return (
    <>
      <div className="line-style-row" role="group" aria-label="Angle label">
        {ANGLE_LABELS.map((label) => (
          <button
            key={label}
            type="button"
            className={`line-choice angle-label${label === currentLabel ? ' active' : ''}`}
            aria-pressed={label === currentLabel}
            title={{ value: 'Show the value', name: 'Show the name', none: 'Show no label' }[label]}
            onClick={() => kernel.setAngleStyle(object.id, { label })}
          >
            {labelTexts[label]}
          </button>
        ))}
      </div>
      <div className="line-style-row" role="group" aria-label="Angle mark">
        {ANGLE_MARKS.map((mark) => (
          <button
            key={mark}
            type="button"
            className={`line-choice angle-mark${mark === currentMark ? ' active' : ''}`}
            aria-pressed={mark === currentMark}
            aria-label={mark}
            title={mark}
            onClick={() => kernel.setAngleStyle(object.id, { mark })}
          >
            <AngleSample mark={mark} />
          </button>
        ))}
      </div>
      <label className="line-style-row angle-radius" title="Size of the arc">
        <AngleSample />
        <input
          type="range"
          aria-label="Size of the arc"
          min={ANGLE_RADIUS.min}
          max={ANGLE_RADIUS.max}
          value={radius}
          // A slide is one undo step.
          onPointerDown={(event) => {
            if (event.button === 0) startSlide();
          }}
          onPointerUp={endSlide}
          onPointerCancel={endSlide}
          onChange={(event) =>
            kernel.setAngleStyle(object.id, { radius: Number(event.currentTarget.value) })
          }
        />
      </label>
    </>
  );
}

/**
 * Pickers for how an object is drawn (line type, width and color; for a
 * measured angle also its label, mark and arc size), shared by the canvas's right-click
 * menu and the algebra pane.
 */
export function LineStyleControls({ object }: { object: GeoObject }) {
  const {
    dash: currentDash = 'solid',
    width: currentWidth = 'normal',
    color: currentColor = 'black',
  } = object.lineStyle ?? {};
  return (
    <div className="line-style-controls" onClick={(event) => event.stopPropagation()}>
      {object.measurement === 'angle' ? (
        <AngleStyleRows object={object} />
      ) : (
        <div className="line-style-row" role="group" aria-label="Line type">
          {LINE_DASHES.map((dash) => (
            <button
              key={dash}
              type="button"
              className={`line-choice${dash === currentDash ? ' active' : ''}`}
              aria-pressed={dash === currentDash}
              aria-label={dash}
              title={dash}
              onClick={() => kernel.setLineStyle(object.id, { dash })}
            >
              <LineSample dash={dash} />
            </button>
          ))}
        </div>
      )}
      <div className="line-style-row" role="group" aria-label="Line width">
        {LINE_WIDTHS.map((width) => (
          <button
            key={width}
            type="button"
            className={`line-choice${width === currentWidth ? ' active' : ''}`}
            aria-pressed={width === currentWidth}
            aria-label={width}
            title={width}
            onClick={() => kernel.setLineStyle(object.id, { width })}
          >
            <LineSample width={width} />
          </button>
        ))}
      </div>
      <div className="line-style-row" role="group" aria-label="Line color">
        {LINE_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className={`line-color${color === currentColor ? ' active' : ''}`}
            aria-pressed={color === currentColor}
            aria-label={color}
            title={color}
            style={{ background: LINE_COLOR_FORMS[color].css }}
            onClick={() => kernel.setLineStyle(object.id, { color })}
          />
        ))}
      </div>
    </div>
  );
}
