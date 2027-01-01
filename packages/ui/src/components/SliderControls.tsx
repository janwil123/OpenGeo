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
 * Slider widgets: the canvas overlay that renders every slider object as a
 * draggable control, and the declaration popover the slider tool opens.
 *
 * Sliders are UI, not geometry: they live in an overlay on the canvas panel
 * (a draggable box, top-right by default), not in the SVG scene — their
 * pointer events never reach the canvas, so dragging a slider never pans
 * or drags the construction underneath. The kernel remains the source of
 * truth: the overlay re-renders from the kernel's version like everything
 * else, and a whole drag undoes as one step (a transaction around the
 * value changes).
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { type GeoObject } from 'kernel';
import { formatDisplay } from '../format';
import { kernel } from '../kernelStore';
import { resolveLatexGreeks } from '../latex';

/** The slider objects to show: number objects with slider metadata, visible. */
function sliderObjects(objects: GeoObject[]): GeoObject[] {
  return objects.filter(
    (object) =>
      object.slider !== undefined && !object.hidden && typeof object.value === 'number',
  );
}

/**
 * The slider box: one draggable control per slider object, plus a grip
 * handle that moves the whole box around the canvas. It opens at the
 * top-right (below the canvas toolbar) and stays where it is dragged to
 * for the session (the position is UI state, not construction data).
 *
 * The box itself is a canvas overlay: its pointer events never reach the
 * SVG, so dragging it — or a slider — never pans or drags the
 * construction underneath. The kernel remains the source of truth for the
 * values; the box position is pure UI.
 */
export function SliderOverlay({
  selectedId,
  onSelect,
  size,
  onContextMenu,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Canvas panel size (px) — keeps the dragged box inside the canvas. */
  size: { width: number; height: number };
  /**
   * Open the object's right-click menu (rename / hide / delete) at the
   * event's screen position — the same menu the SVG objects get.
   */
  onContextMenu: (objectId: string, event: { clientX: number; clientY: number }) => void;
}) {
  // One slider drag at a time: the transaction wrapping it starts on
  // pointerdown and ends on pointerup, so a whole slider drag undoes as
  // one step. (Keyboard input — arrows on a focused slider — changes the
  // value directly: one step per keypress.)
  const dragging = useRef(false);

  // The box position within the canvas panel (px); null = the default
  // top-right spot (see the .slider-stack CSS).
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  // The in-progress box drag: pointer identity, where it grabbed, and the
  // box's position and size at that moment.
  const boxDrag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const sliders = sliderObjects(kernel.listObjects());

  /** Grab the box by its handle: remember where, and start following.
   * Primary button only — a right-click must not start a box drag. */
  const onBoxPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const stack = stackRef.current;
    const panel = stack?.parentElement;
    if (!stack || !panel) return;
    const stackRect = stack.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const left = stackRect.left - panelRect.left;
    const top = stackRect.top - panelRect.top;
    setPos({ left, top });
    boxDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left,
      top,
      width: stackRect.width,
      height: stackRect.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  /** Follow the pointer, keeping the box inside the canvas panel. */
  const onBoxPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = boxDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const left = drag.left + (event.clientX - drag.startX);
    const top = drag.top + (event.clientY - drag.startY);
    setPos({
      left: Math.min(Math.max(0, left), Math.max(0, size.width - drag.width)),
      top: Math.min(Math.max(0, top), Math.max(0, size.height - drag.height)),
    });
  };

  const onBoxPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (boxDrag.current?.pointerId === event.pointerId) boxDrag.current = null;
  };

  return (
    // Always mounted (so the dragged position survives removing all
    // sliders); hidden while empty.
    <div
      ref={stackRef}
      className={`slider-stack${sliders.length === 0 ? ' empty' : ''}`}
      style={pos ? { left: pos.left, top: pos.top, right: 'auto' } : undefined}
    >
      <div
        className="slider-stack-handle"
        title="Drag to move the slider panel"
        onPointerDown={onBoxPointerDown}
        onPointerMove={onBoxPointerMove}
        onPointerUp={onBoxPointerUp}
        onPointerCancel={onBoxPointerUp}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          {[3, 6, 9].map((y) => (
            <g key={y}>
              <circle cx="4" cy={y} r="1.1" fill="currentColor" />
              <circle cx="8" cy={y} r="1.1" fill="currentColor" />
            </g>
          ))}
        </svg>
      </div>
      {sliders.map((object) => (
        <SliderRow
          key={object.id}
          object={object}
          selected={object.id === selectedId}
          onSelect={onSelect}
          onContextMenu={onContextMenu}
          onDragStart={() => {
            dragging.current = true;
            kernel.beginTransaction();
          }}
          onDragEnd={() => {
            if (!dragging.current) return;
            dragging.current = false;
            kernel.endTransaction();
          }}
        />
      ))}
    </div>
  );
}

/** One slider control: label, range input, current value. */
function SliderRow({
  object,
  selected,
  onSelect,
  onContextMenu,
  onDragStart,
  onDragEnd,
}: {
  object: GeoObject;
  selected: boolean;
  onSelect: (id: string | null) => void;
  onContextMenu: (objectId: string, event: { clientX: number; clientY: number }) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const limits = object.slider;
  if (!limits) return null;
  const value = object.value as number;
  return (
    <div
      className={`slider-row${selected ? ' selected' : ''}`}
      onClick={() => onSelect(object.id)}
      onContextMenu={(event) => {
        // The object menu (rename / hide / delete) replaces the browser's
        // native one — right-clicking anywhere on the row targets it.
        event.preventDefault();
        onContextMenu(object.id, event);
      }}
      title={`Slider "${object.label}" — drag to change the value`}
    >
      <span className="slider-label">{object.label}</span>
      <input
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={value}
        onPointerDown={(event) => {
          // Only the primary button drags the value: a right-click must
          // not open a transaction (it opens the object's context menu,
          // and a transaction left open would block undo/redo).
          if (event.button !== 0) return;
          onDragStart();
        }}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        onChange={(event) =>
          kernel.setSliderValue(object.id, Number(event.currentTarget.value))
        }
      />
      <span className="slider-value">{formatDisplay(value)}</span>
    </div>
  );
}

/** Limit presets of the declaration menu. */
const LIMIT_PRESETS = [
  { label: '0 … 180', min: '0', max: '180' },
  { label: '0 … 360', min: '0', max: '360' },
  { label: '−10 … 10', min: '-10', max: '10' },
  { label: '−1 … 1', min: '-1', max: '1' },
] as const;

/** Step presets of the declaration menu. */
const STEP_PRESETS = ['0.01', '0.1', '0.25', '0.5', '1', '5', '15'] as const;

/**
 * A step and a start value that suit the limits, or null while the limits
 * are incomplete or reversed (half-typed).
 *
 * The step is the power of ten that divides the range into 100 to 1000
 * steps. The start is 45 for ranges that look like degrees; otherwise the
 * middle of the range, or of its positive part when it extends below zero —
 * the middle of −10 … 10 would be 0, which collapses most constructions.
 */
function defaultsForLimits(
  minText: string,
  maxText: string,
): { step: string; start: string } | null {
  if (minText.trim() === '' || maxText.trim() === '') return null;
  const min = Number(minText);
  const max = Number(maxText);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return null;
  // The tiny addition keeps exact powers of ten from rounding down.
  const exponent = Math.floor(Math.log10((max - min) / 100) + 1e-9);
  const step = Number(`1e${exponent}`);
  const isDegrees = (max === 180 || max === 360) && (min === 0 || min === -max);
  const low = max > 0 ? Math.max(min, 0) : min;
  const middle = isDegrees ? 45 : (low + max) / 2;
  const snapped = min + Math.round((middle - min) / step) * step;
  return { step: String(step), start: String(parseFloat(snapped.toPrecision(12))) };
}

/**
 * Greek letters for the name picker: the kernel's angle auto-label pool
 * (Latin-confusable ι/υ/ο skipped) plus π — natural for angles, which the
 * pool skips only for *auto* labels (manual labels may use it).
 */
const GREEK_LABELS = 'αβγδεζηθκλμνξρστφχψω'.split('').concat('π');

/**
 * The next free capital label for a new slider — the kernel's auto-label
 * pool for numbers. '' when none is free (the kernel then auto-labels).
 */
function nextFreeLabel(): string {
  const used = new Set(kernel.listObjects().map((object) => object.label));
  for (const letter of 'ABCDEFGHJKLMNPQRSTUVWXYZ') {
    if (!used.has(letter)) return letter;
  }
  return '';
}

/**
 * The slider declaration popover, opened by the slider tool at the click
 * position: name, limits and step (preset menus, with the numbers always
 * editable) and start value. The step and the start value follow the limits
 * until they are set by hand. Confirming defines
 * `label = Slider(start, min, max, step)`; the kernel validates and
 * reports errors inline. Enter adds, Esc (anywhere) cancels.
 */
export function SliderDraft({
  position,
  size,
  onDone,
}: {
  /** Click position (px, within the canvas panel) the popover opens at. */
  position: { x: number; y: number };
  /** Canvas panel size (px), to keep the popover inside it. */
  size: { width: number; height: number };
  /** Close the popover — after adding or cancelling. */
  onDone: () => void;
}) {
  const [label, setLabel] = useState(nextFreeLabel);
  const [limitPreset, setLimitPreset] = useState<string>(LIMIT_PRESETS[0].label);
  const [min, setMin] = useState<string>(LIMIT_PRESETS[0].min);
  const [max, setMax] = useState<string>(LIMIT_PRESETS[0].max);
  const [stepEdited, setStepEdited] = useState(false);
  const [startEdited, setStartEdited] = useState(false);
  const [step, setStep] = useState('1');
  const [start, setStart] = useState('45');
  const [error, setError] = useState<string | null>(null);

  /** Set the limits, and with them the step and start not set by hand. */
  const changeLimits = (nextMin: string, nextMax: string) => {
    setMin(nextMin);
    setMax(nextMax);
    const defaults = defaultsForLimits(nextMin, nextMax);
    if (!defaults) return;
    if (!stepEdited) setStep(defaults.step);
    if (!startEdited) setStart(defaults.start);
  };

  const add = () => {
    try {
      const rhs = `Slider(${start.trim()}, ${min.trim()}, ${max.trim()}, ${step.trim()})`;
      // LaTeX-style names resolve (`\alpha` → α); the kernel validates.
      const name = resolveLatexGreeks(label.trim());
      kernel.define(name.length > 0 ? `${name} = ${rhs}` : rhs);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // Keep the popover inside the canvas panel.
  const left = Math.min(Math.max(8, position.x), Math.max(8, size.width - 236));
  const top = Math.min(Math.max(8, position.y), Math.max(8, size.height - 310));

  return (
    <form
      className="draft-popover"
      style={{ left, top }}
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <div className="draft-title">New slider</div>
      <div className="draft-row draft-name-row">
        <label className="draft-field">
          Name
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="(auto — or α, \alpha)"
            autoFocus
          />
        </label>
        <select
          className="draft-greek"
          value=""
          title="Pick a Greek letter for the name (or type one — \alpha works too)"
          onChange={(event) => {
            if (event.target.value) setLabel(event.target.value);
          }}
        >
          <option value="">Greek…</option>
          {GREEK_LABELS.map((letter) => (
            <option key={letter} value={letter}>
              {letter}
            </option>
          ))}
        </select>
      </div>
      <label className="draft-field">
        Limits
        <select
          value={limitPreset}
          onChange={(event) => {
            setLimitPreset(event.target.value);
            const preset = LIMIT_PRESETS.find((p) => p.label === event.target.value);
            if (preset) changeLimits(preset.min, preset.max);
          }}
        >
          <option value="custom">Custom</option>
          {LIMIT_PRESETS.map((preset) => (
            <option key={preset.label} value={preset.label}>
              {preset.label}
            </option>
          ))}
        </select>
      </label>
      <div className="draft-row">
        <label className="draft-field">
          From
          <input
            type="number"
            step="any"
            value={min}
            onChange={(event) => {
              changeLimits(event.target.value, max);
              setLimitPreset('custom');
            }}
          />
        </label>
        <label className="draft-field">
          To
          <input
            type="number"
            step="any"
            value={max}
            onChange={(event) => {
              changeLimits(min, event.target.value);
              setLimitPreset('custom');
            }}
          />
        </label>
      </div>
      <div className="draft-row">
        <label className="draft-field">
          Step
          <input
            type="number"
            step="any"
            value={step}
            onChange={(event) => {
              setStep(event.target.value);
              setStepEdited(true);
            }}
          />
        </label>
        <label className="draft-field">
          Common steps
          <select
            value={(STEP_PRESETS as readonly string[]).includes(step) ? step : 'custom'}
            onChange={(event) => {
              setStep(event.target.value);
              setStepEdited(true);
            }}
          >
            <option value="custom" disabled>
              Custom
            </option>
            {STEP_PRESETS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="draft-field">
        Start
        <input
          type="number"
          step="any"
          value={start}
          onChange={(event) => {
            setStart(event.target.value);
            setStartEdited(true);
          }}
        />
      </label>
      <div className="draft-actions">
        <button type="submit" className="draft-add">
          Add
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
      {error && <div className="row-error">{error}</div>}
    </form>
  );
}