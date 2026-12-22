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

import { useEffect, useRef, useState } from 'react';
import { formatMeasurement, formatValue, segmentEndpointLabel, type GeoObject, type Point2 } from 'kernel';
import { kernel } from '../kernelStore';

export function AlgebraSidebar({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(true);
  const objects = kernel.listObjects();

  // A segment's length measurement is not a separate row: it is shown on
  // the segment's own row (|a| = 5 next to its definition), so the
  // measurement rows that target a segment are hidden here.
  const byLabel = new Map(objects.map((object) => [object.label, object]));
  const segmentLengths = new Map<string, GeoObject>();
  const hiddenMeasurementIds = new Set<string>();
  for (const object of objects) {
    if (object.measurement !== 'length' || object.deps.length !== 1) continue;
    const dep = byLabel.get(object.deps[0]);
    if (dep?.kind === 'segment') {
      segmentLengths.set(dep.label, object);
      hiddenMeasurementIds.add(object.id);
    }
  }
  const visibleObjects = objects.filter((object) => !hiddenMeasurementIds.has(object.id));

  return (
    <aside className={`sidebar${open ? '' : ' collapsed'}`}>
      <div className="sidebar-header">
        {open && <h2 className="sidebar-title">Algebra</h2>}
        <button
          type="button"
          className="sidebar-toggle"
          onClick={() => setOpen((value) => !value)}
          title={open ? 'Hide algebra panel' : 'Show algebra panel'}
        >
          {open ? '»' : '☰'}
        </button>
      </div>
      {open && (
        <section className="object-list">
          {visibleObjects.length === 0 && <p className="empty">No objects yet.</p>}
          {visibleObjects.map((object) => (
            <ObjectRow
              key={object.id}
              object={object}
              selected={object.id === selectedId}
              onSelect={() => onSelect(object.id)}
              segmentLength={segmentLengths.get(object.label)}
            />
          ))}
        </section>
      )}
      {open && <DefinitionForm />}
    </aside>
  );
}

/**
 * The definition input: type any definition — `x = |AB| / |BC|`,
 * `r = 2.5`, `f(x) = x^2`, a bare expression — and press Enter to create
 * the object (`|AB|` is the pipe shorthand for a segment's length).
 * Errors show inline until the next successful definition.
 */
function DefinitionForm() {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (trimmed.length === 0) return;
    try {
      kernel.define(trimmed);
      setValue('');
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <form className="define-form" onSubmit={submit}>
      <input
        className="define-input"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError(null);
        }}
        placeholder="Define:  x = |AB| / |BC|"
        spellCheck={false}
        autoComplete="off"
        aria-label="Define a new object"
        title="Type any definition and press Enter — |AB| is a segment's length"
      />
      {error && <span className="row-error">{error}</span>}
    </form>
  );
}

function ObjectRow({
  object,
  selected,
  onSelect,
  segmentLength,
}: {
  object: GeoObject;
  selected: boolean;
  onSelect: () => void;
  /** The segment's own length measurement, shown in this row's cell. */
  segmentLength?: GeoObject;
}) {
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(object.definition);
  const cancelRef = useRef(false);

  const startEdit = (event: React.MouseEvent) => {
    event.stopPropagation();
    setDraft(object.definition);
    setEditing(true);
  };

  const commitEdit = () => {
    try {
      kernel.update(object.id, draft);
      setEditing(false);
      setError(null);
    } catch (err) {
      // Stay in edit mode so the user can fix the input.
      setError(errorMessage(err));
    }
  };

  const handleRemove = (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      kernel.removeObject(object.id);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleToggleHide = (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      kernel.setHidden(object.id, !object.hidden);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div
      className={`object-row${selected ? ' selected' : ''}${object.hidden ? ' hidden-object' : ''}${object.value === null ? ' nonexistent' : ''}`}
      onClick={onSelect}
      title={object.deps.length > 0 ? `depends on: ${object.deps.join(', ')}` : undefined}
    >
      <span className="label">{object.label}</span>
      <span className="kind">{object.kind}</span>
      {editing ? (
        <input
          className="edit-input"
          value={draft}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (cancelRef.current) {
              cancelRef.current = false;
              setEditing(false);
              setDraft(object.definition);
            } else {
              commitEdit();
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              cancelRef.current = true;
              event.currentTarget.blur();
            }
          }}
        />
      ) : (
        <>
          <span className="value">
            {object.value === null ? (
              <span
                className="nonexistent-value"
                title="Does not exist — the intersection is empty; the point reappears when the geometry intersects again"
              >
                does not exist
              </span>
            ) : object.measurement ? (
              formatMeasurement(object)
            ) : Array.isArray(object.value) ? (
              object.value.length === 0 ? (
                '∅'
              ) : (
                <span className="point-list-value">
                  {object.value.map((p, i) => (
                    <span key={i}>
                      {object.label}_{i + 1} = {formatValue(p)}
                    </span>
                  ))}
                </span>
              )
            ) : (
              formatValue(object.value, object.label)
            )}
          </span>
          <span className="definition">
            <code>{object.definition}</code>
            {segmentLength && segmentLength.value !== null && (
              <span className="segment-length" title={`Length of ${object.label}`}>
                |{segmentEndpointLabel(object)}| = {formatMeasurement(segmentLength)}
              </span>
            )}
          </span>
          {object.kind === 'point' && <PointControls object={object} />}
          {object.slider && <SliderValueControl object={object} />}
          <button
            type="button"
            className="edit"
            onClick={startEdit}
            title="Edit definition (Enter saves, Esc cancels)"
          >
            ✎
          </button>
        </>
      )}
      <button
        type="button"
        className="visibility"
        onClick={handleToggleHide}
        title={object.hidden ? 'Show on canvas' : 'Hide on canvas'}
      >
        <EyeIcon hidden={Boolean(object.hidden)} />
      </button>
      <button
        type="button"
        className="remove"
        onClick={handleRemove}
        title="Delete (cascades to objects that depend on it)"
      >
        ✕
      </button>
      {error && <span className="row-error">{error}</span>}
    </div>
  );
}

/**
 * Geometric eye icon for the visibility toggle: an open eye when the
 * object is shown, the same eye with a slash when it is hidden.
 */
function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <path
        d="M1.8 8 Q8 3.4, 14.2 8 Q8 12.6, 1.8 8 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="8" r="1.9" fill="currentColor" />
      {hidden && (
        <line
          x1="3"
          y1="13.2"
          x2="13"
          y2="2.8"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

/** Editable coordinates for a *free* point; dependent points show a badge. */
function PointControls({ object }: { object: GeoObject }) {
  const point = object.value as Point2 | null;

  if (point === null) {
    // A nonexistent point (its intersection is empty) has no coordinates —
    // it reappears with values when the geometry intersects again.
    return (
      <span
        className="dependent-badge"
        title="Does not exist — the intersection is empty; the point reappears when the geometry intersects again"
      >
        does not exist
      </span>
    );
  }

  if (object.deps.length > 0) {
    if (kernel.canMoveAlong(object)) {
      // Attached to a line, segment or circle: dragging it on the canvas
      // slides it along the object (a segment clamps the slide to its
      // endpoints).
      return (
        <span
          className="dependent-badge"
          title={`Attached to ${object.deps.join(', ')} — drag it on the canvas to move it along the object`}
        >
          on {object.deps.join(', ')}
        </span>
      );
    }
    return (
      <span
        className="dependent-badge"
        title={`Dependent point — fixed by its definition (depends on ${object.deps.join(', ')})`}
      >
        dependent
      </span>
    );
  }

  const commit = (axis: 'x' | 'y', raw: string) => {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    try {
      const current = kernel.getObject(object.id).value as Point2;
      kernel.movePoint(
        object.id,
        axis === 'x' ? value : current.x,
        axis === 'y' ? value : current.y,
      );
    } catch {
      // Ignore invalid moves; the kernel state stays consistent.
    }
  };

  return (
    <span className="point-controls">
      <CoordinateInput axis="x" value={point.x} onCommit={(raw) => commit('x', raw)} />
      <CoordinateInput axis="y" value={point.y} onCommit={(raw) => commit('y', raw)} />
    </span>
  );
}

/**
 * The exact-value input of a slider: type a value and the kernel clamps it
 * to the limits and snaps it to the step. The canvas slider widget is the
 * drag interface; this is the typing interface (Enter or leaving the field
 * commits).
 */
function SliderValueControl({ object }: { object: GeoObject }) {
  const limits = object.slider;
  const [text, setText] = useState(String(object.value));
  const [focused, setFocused] = useState(false);

  // Sync from the kernel when not being edited (e.g. after a drag).
  useEffect(() => {
    if (!focused) setText(String(object.value));
  }, [object.value, focused]);

  const commit = () => {
    const value = Number(text);
    if (!Number.isFinite(value)) return;
    try {
      kernel.setSliderValue(object.id, value);
    } catch {
      // Ignore invalid values; the kernel state stays consistent.
    }
  };

  if (!limits) return null;
  return (
    <label
      className="coord"
      title={`Slider ${limits.min} … ${limits.max}, step ${limits.step} — typed values are clamped and snapped`}
    >
      <input
        value={text}
        inputMode="decimal"
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
    </label>
  );
}

function CoordinateInput({
  axis,
  value,
  onCommit,
}: {
  axis: 'x' | 'y'
  value: number
  onCommit: (raw: string) => void;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);

  // Sync from the kernel when not being edited (e.g. after a cascade update).
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);

  return (
    <label className="coord">
      {axis}
      <input
        value={text}
        inputMode="decimal"
        size={5}
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onCommit(text);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
    </label>
  );
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}