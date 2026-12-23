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
 * Canvas formula boxes: draggable text boxes anchored at world coordinates,
 * each showing a rendered expression (KaTeX) and its live value. The text
 * tool places a box (the TextDraft popover expands LaTeX sugar like
 * `\frac{|AB|}{|CD|}` to the kernel's expression language); double-clicking
 * a box edits it; dragging moves the anchor — a whole drag undoes as one
 * step. Boxes are number objects (`kernel.defineText`): they recompute like
 * anything else, are saved with the construction, and are skipped by the
 * tkz-euclide export.
 */

import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { expressionToLatex } from 'renderer';
import { worldToScreen, type Size, type Viewport } from 'renderer';
import { type GeoObject } from 'kernel';
import { formatDisplay } from '../format';
import { kernel } from '../kernelStore';
import { latexToExpression } from '../latex';

/**
 * The formula-box popover of the text tool, opened at the click position:
 * type the expression — LaTeX-style (`\frac{|AB|}{|CD|}`, `\sqrt{2}`,
 * `x^{2}`, Greek names) or plain (`|AB| / |BC|`) — and press Enter. Esc
 * cancels (the canvas-wide handler).
 */
export function TextDraft({
  position,
  size,
  anchor,
  onDone,
}: {
  /** Click position (px, within the canvas panel) the popover opens at. */
  position: { x: number; y: number };
  /** Canvas panel size (px), to keep the popover inside it. */
  size: Size;
  /** World coordinates the box is anchored at (the click position). */
  anchor: { x: number; y: number };
  /** Close the popover — after adding or cancelling. */
  onDone: () => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    try {
      // LaTeX sugar expands to the kernel's expression language; the
      // kernel validates, evaluates and anchors the box (one undo step).
      kernel.defineText(latexToExpression(text.trim()), anchor);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // Keep the popover inside the canvas panel.
  const left = Math.min(Math.max(8, position.x), Math.max(8, size.width - 236));
  const top = Math.min(Math.max(8, position.y), Math.max(8, size.height - 160));

  return (
    <form
      className="draft-popover"
      style={{ left, top }}
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <div className="draft-title">Formula box</div>
      <label className="draft-field">
        Expression — LaTeX-style
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={'\\frac{|AB|}{|CD|},  \\sqrt{2},  |AB| / |BC|'}
          autoFocus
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

/**
 * The formula boxes on the canvas: one absolutely-positioned box per
 * anchored number object, placed through the viewport transform — so the
 * boxes stay on the figure when the view pans or zooms.
 */
export function TextOverlay({
  viewport,
  size,
  selectedId,
  onSelect,
  onContextMenu,
}: {
  viewport: Viewport;
  size: Size;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /**
   * Open the object's right-click menu (rename / hide / delete) at the
   * event's screen position — the same menu the SVG objects get.
   */
  onContextMenu: (objectId: string, event: { clientX: number; clientY: number }) => void;
}) {
  const boxes = kernel.listObjects().filter(
    (object) => object.textAnchor && object.kind === 'number' && !object.hidden,
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = boxes.find((object) => object.id === editingId) ?? null;

  return (
    <>
      {boxes.map((object) => (
        <TextRow
          key={object.id}
          object={object}
          viewport={viewport}
          size={size}
          selected={object.id === selectedId}
          onSelect={onSelect}
          onContextMenu={onContextMenu}
          onEdit={() => setEditingId(object.id)}
        />
      ))}
      {editing && editing.textAnchor && (
        <TextEditPopover
          object={editing}
          position={worldToScreen({ kind: 'point', ...editing.textAnchor }, viewport, size)}
          size={size}
          onDone={() => setEditingId(null)}
        />
      )}
    </>
  );
}

/** One formula box: rendered expression + live value; drag to move, double-click to edit. */
function TextRow({
  object,
  viewport,
  size,
  selected,
  onSelect,
  onContextMenu,
  onEdit,
}: {
  object: GeoObject;
  viewport: Viewport;
  size: Size;
  selected: boolean;
  onSelect: (id: string | null) => void;
  onContextMenu: (objectId: string, event: { clientX: number; clientY: number }) => void;
  onEdit: () => void;
}) {
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    anchorX: number;
    anchorY: number;
    moved: boolean;
  } | null>(null);

  const html = useMemo(
    () => katex.renderToString(expressionToLatex(object.rhs), { throwOnError: false }),
    [object.rhs],
  );

  const anchor = object.textAnchor;
  if (!anchor) return null;
  const position = worldToScreen({ kind: 'point', ...anchor }, viewport, size);
  const valueText =
    typeof object.value === 'number' && Number.isFinite(object.value)
      ? formatDisplay(object.value)
      : '—';

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      anchorX: anchor.x,
      anchorY: anchor.y,
      moved: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== event.pointerId) return;
    const dx = event.clientX - d.startX;
    const dy = event.clientY - d.startY;
    // A few pixels of slack: a plain click selects instead of dragging.
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    if (!d.moved) {
      d.moved = true;
      kernel.beginTransaction();
    }
    // Screen delta → world delta (screen y grows downward).
    kernel.setTextAnchor(object.id, {
      x: d.anchorX + dx / viewport.scale,
      y: d.anchorY - dy / viewport.scale,
    });
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== event.pointerId) return;
    drag.current = null;
    if (d.moved) {
      kernel.endTransaction();
    } else {
      onSelect(object.id);
    }
  };

  return (
    <div
      className={`text-box${selected ? ' selected' : ''}`}
      style={{ left: position.x, top: position.y }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={onEdit}
      onContextMenu={(event) => {
        // The object menu (rename / hide / delete) replaces the browser's
        // native one — right-clicking anywhere on the box targets it.
        event.preventDefault();
        onContextMenu(object.id, event);
      }}
      title={`Formula "${object.label}" — drag to move, double-click to edit`}
    >
      <span className="text-box-math" dangerouslySetInnerHTML={{ __html: html }} />
      <span className="text-box-value">= {valueText}</span>
    </div>
  );
}

/** The edit popover: double-click a box to change its expression. */
function TextEditPopover({
  object,
  position,
  size,
  onDone,
}: {
  object: GeoObject;
  position: { x: number; y: number };
  size: Size;
  onDone: () => void;
}) {
  const [text, setText] = useState(expressionOf(object));
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    try {
      // update re-parses the expression; the box keeps its label and anchor.
      kernel.update(object.id, latexToExpression(text.trim()));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const left = Math.min(Math.max(8, position.x), Math.max(8, size.width - 236));
  const top = Math.min(Math.max(8, position.y), Math.max(8, size.height - 160));

  return (
    <form
      className="draft-popover"
      style={{ left, top }}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="draft-title">Edit formula — {object.label}</div>
      <label className="draft-field">
        Expression — LaTeX-style
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={'\\frac{|AB|}{|CD|},  \\sqrt{2},  |AB| / |BC|'}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onDone();
          }}
        />
      </label>
      <div className="draft-actions">
        <button type="submit" className="draft-add">
          Save
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
      {error && <div className="row-error">{error}</div>}
    </form>
  );
}

/** The expression part of a definition (without a `label =` prefix). */
function expressionOf(object: GeoObject): string {
  const prefix = `${object.label} =`;
  return object.definition.startsWith(prefix)
    ? object.definition.slice(prefix.length).trim()
    : object.definition;
}