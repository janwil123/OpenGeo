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
import { formatMeasurement, formatValue, type GeoObject, type Point2 } from 'kernel';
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
          {objects.length === 0 && <p className="empty">No objects yet.</p>}
          {objects.map((object) => (
            <ObjectRow
              key={object.id}
              object={object}
              selected={object.id === selectedId}
              onSelect={() => onSelect(object.id)}
            />
          ))}
        </section>
      )}
    </aside>
  );
}

function ObjectRow({
  object,
  selected,
  onSelect,
}: {
  object: GeoObject;
  selected: boolean;
  onSelect: () => void;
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

  return (
    <div
      className={`object-row${selected ? ' selected' : ''}`}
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
            {object.measurement
              ? formatMeasurement(object)
              : formatValue(object.value, object.label)}
          </span>
          <span className="definition">
            <code>{object.definition}</code>
          </span>
          {object.kind === 'point' && <PointControls object={object} />}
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

/** Editable coordinates for a *free* point; dependent points show a badge. */
function PointControls({ object }: { object: GeoObject }) {
  const point = object.value as Point2;

  if (object.deps.length > 0) {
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