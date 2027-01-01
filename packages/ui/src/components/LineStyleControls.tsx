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

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import {
  ANGLE_RADIUS,
  LINE_COLORS,
  LINE_DASHES,
  LINE_WIDTHS,
  defaultLineColor,
  type GeoObject,
  type LineStyle,
} from 'kernel';
import {
  LINE_COLOR_FORMS,
  defaultAngleStyle,
  shownAngleStyle,
  svgLineStyle,
  type ShownAngleStyle,
} from 'renderer';
import { formatMeasurement } from '../format';
import { kernel } from '../kernelStore';
import { settingsStore } from '../settingsStore';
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
export function AngleSample({
  mark = 'arc',
  line = {},
}: {
  mark?: ShownAngleStyle['mark'];
  line?: LineStyle;
}) {
  const { rightAngleStyle } = useSyncExternalStore(
    settingsStore.subscribe,
    settingsStore.getSettings,
  );
  const color = LINE_COLOR_FORMS[line.color ?? 'black'].css;
  if (mark === 'right-angle') {
    return (
      <svg viewBox="0 0 22 18" width="22" height="18" fill="none" aria-hidden="true">
        <path d="M 3 1 V 16 H 20" stroke="currentColor" strokeWidth="1" />
        {rightAngleStyle === 'square' ? (
          <path d="M 3 8 H 11 V 16" stroke={color} strokeWidth="1.4" />
        ) : (
          <>
            <path d="M 3 5 A 11 11 0 0 1 14 16" stroke={color} strokeWidth="1.4" />
            <circle cx="7" cy="12" r="1.2" fill={color} />
          </>
        )}
      </svg>
    );
  }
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
        stroke={color}
        strokeWidth="1.4"
      />
    </svg>
  );
}

/** Choices in the order they are offered. */
const LABEL_CHOICES = ['value', 'name', 'none'] as const;
const MARK_CHOICES = ['arc', 'double-arc', 'triple-arc', 'tick', 'double-tick', 'triple-tick'] as const;
/** Characters for labels that are hard to type. */
const LABEL_CHARACTERS = ['α', 'β', 'γ', 'δ', 'ε', 'θ', 'φ', 'ω', 'π', '°'];

/**
 * Makes everything between `start` and `end` one undo step. Ends it, too,
 * when the controls disappear: an open transaction would block undo.
 */
function useUndoStep() {
  const isOpen = useRef(false);
  const start = useCallback(() => {
    if (isOpen.current) return;
    isOpen.current = true;
    kernel.beginTransaction();
  }, []);
  const end = useCallback(() => {
    if (!isOpen.current) return;
    isOpen.current = false;
    kernel.endTransaction();
  }, []);
  useEffect(() => end, [end]);
  return { start, end };
}

/** The label in the user's own words; an empty one brings back the default. */
function AngleTextRows({ object }: { object: GeoObject }) {
  const typing = useUndoStep();
  const input = useRef<HTMLInputElement>(null);
  const text = object.angleStyle?.text;
  /** Insert at the caret, leaving that `back` characters before the end. */
  const insert = (character: string, back = 0) => {
    const field = input.current;
    if (!field) return;
    field.focus();
    // Like typing it: replaces the selection, and fires `onChange`.
    field.setRangeText(
      character,
      field.selectionStart ?? field.value.length,
      field.selectionEnd ?? field.value.length,
      'end',
    );
    const caret = (field.selectionEnd ?? field.value.length) - back;
    kernel.setAngleStyle(object.id, { text: field.value });
    requestAnimationFrame(() => field.setSelectionRange(caret, caret));
  };
  return (
    <>
      <input
        ref={input}
        className={`angle-text${text === undefined ? '' : ' active'}`}
        aria-label="Own label"
        placeholder="own label, e.g. 2α or pi/2"
        title="Your own label: Greek letters by name (alpha), subscripts as β_1, fractions as \frac{π}{3}. It does not change with the angle."
        value={text ?? ''}
        maxLength={60}
        spellCheck={false}
        autoComplete="off"
        onFocus={typing.start}
        onBlur={typing.end}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        onChange={(event) => kernel.setAngleStyle(object.id, { text: event.currentTarget.value })}
      />
      <div className="line-style-row angle-characters" role="group" aria-label="Insert into the label">
        {LABEL_CHARACTERS.map((character) => (
          <button
            key={character}
            type="button"
            title={`Insert ${character}`}
            // Keep the focus, and with it the caret, in the field.
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => insert(character)}
          >
            {character}
          </button>
        ))}
        <button
          type="button"
          title="Insert a fraction: \frac{…}{…}"
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => insert('\\frac{}{}', 3)}
        >
          <svg viewBox="0 0 12 16" width="10" height="14" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M 1 8 H 11" strokeWidth="1.3" />
            <path d="M 4 1.5 H 8 V 5.5 H 4 Z M 4 10.5 H 8 V 14.5 H 4 Z" />
          </svg>
        </button>
      </div>
    </>
  );
}

/** Pickers for a measured angle's label, mark and arc radius. */
function AngleStyleRows({ object }: { object: GeoObject }) {
  const shown = shownAngleStyle(object);
  const byDefault = defaultAngleStyle(shown.isRight);
  const radius = object.angleStyle?.radius ?? ANGLE_RADIUS.default;
  const sliding = useUndoStep();
  const labelTexts = { value: formatMeasurement(object), name: object.label, none: 'no label' };
  const marks = shown.isRight ? (['right-angle', ...MARK_CHOICES] as const) : MARK_CHOICES;
  return (
    <>
      <div className="line-style-row" role="group" aria-label="Angle label">
        {LABEL_CHOICES.map((label) => (
          <button
            key={label}
            type="button"
            className={`line-choice angle-label${label === shown.label ? ' active' : ''}`}
            aria-pressed={label === shown.label}
            title={{ value: 'Show the value', name: 'Show the name', none: 'Show no label' }[label]}
            onClick={() =>
              kernel.setAngleStyle(object.id, { label: label === byDefault.label ? 'auto' : label })
            }
          >
            {labelTexts[label]}
          </button>
        ))}
      </div>
      <AngleTextRows object={object} />
      <div className="line-style-row" role="group" aria-label="Angle mark">
        {marks.map((mark) => (
          <button
            key={mark}
            type="button"
            className={`line-choice angle-mark${mark === shown.mark ? ' active' : ''}`}
            aria-pressed={mark === shown.mark}
            aria-label={mark}
            title={mark}
            onClick={() =>
              kernel.setAngleStyle(object.id, {
                mark: mark === byDefault.mark || mark === 'right-angle' ? 'auto' : mark,
              })
            }
          >
            <AngleSample mark={mark} />
          </button>
        ))}
      </div>
      <label className="line-style-row angle-radius" title="Size of the mark">
        <AngleSample />
        <input
          type="range"
          aria-label="Size of the mark"
          min={ANGLE_RADIUS.min}
          max={ANGLE_RADIUS.max}
          value={radius}
          onPointerDown={(event) => {
            if (event.button === 0) sliding.start();
          }}
          onPointerUp={sliding.end}
          onPointerCancel={sliding.end}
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
    color: currentColor = defaultLineColor(object),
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
