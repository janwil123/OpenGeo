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
 * The popover of the rotate and homothety tools: after the point and the
 * center have been picked, this asks for the angle or the ratio — a number or
 * any expression (a slider reference like `α`, `|AB| / |CD|`, …) — and
 * defines the image. That is reactive: moving the point, the center, or a
 * slider behind the number moves it.
 */

import { useRef, useState } from 'react';
import { formatDisplay } from '../format';
import { kernel } from '../kernelStore';
import { latexToExpression } from '../latex';

export interface Transform {
  kind: 'rotate' | 'homothety';
  /** Expression reference of the point to move. */
  point: string;
  /** Expression reference of the center. */
  center: string;
}

const FORMS = {
  rotate: {
    command: 'Rotate',
    title: ({ point, center }: Transform) => `Rotate ${point} around ${center}`,
    field: 'Angle (degrees — a number or expression)',
    placeholder: '45, α or \\alpha, 2 * \\beta + 10',
    initial: '45',
    action: 'Rotate',
  },
  homothety: {
    command: 'Homothety',
    title: ({ point, center }: Transform) => `Homothety of ${point} from ${center}`,
    field: 'Ratio (a number or expression)',
    placeholder: '2, -1/2, k or |AB| / |CD|',
    initial: '2',
    action: 'Create',
  },
};

/**
 * Opened at `position` (px, within the canvas panel) after the two points
 * are picked. Enter (or the button) defines the image; Esc (anywhere)
 * cancels.
 */
export function TransformDraft({
  position,
  size,
  transform,
  onDone,
}: {
  /** Click position (px, within the canvas panel) the popover opens at. */
  position: { x: number; y: number };
  /** Canvas panel size (px), to keep the popover inside it. */
  size: { width: number; height: number };
  transform: Transform;
  /** Close the popover — after adding or cancelling. */
  onDone: () => void;
}) {
  const form = FORMS[transform.kind];
  const [amount, setAmount] = useState(form.initial);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const numbers = kernel
    .listObjects()
    .filter((object) => object.kind === 'number' && typeof object.value === 'number');

  const add = () => {
    try {
      // LaTeX-style input works too (`2 * \alpha + 10`, `\frac{1}{2}`); the
      // kernel validates.
      const expression = latexToExpression(amount.trim());
      kernel.define(`${form.command}(${transform.point}, ${transform.center}, ${expression})`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  /** Put a number's name in place of the selection. */
  const insert = (label: string) => {
    const field = input.current;
    if (!field) return;
    const start = field.selectionStart ?? amount.length;
    setAmount(amount.slice(0, start) + label + amount.slice(field.selectionEnd ?? start));
    field.focus();
    requestAnimationFrame(() => field.setSelectionRange(start + label.length, start + label.length));
  };

  // Keep the popover inside the canvas panel.
  const left = Math.min(Math.max(8, position.x), Math.max(8, size.width - 236));
  const top = Math.min(
    Math.max(8, position.y),
    Math.max(8, size.height - (numbers.length > 0 ? 230 : 160)),
  );

  return (
    <form
      className="draft-popover"
      style={{ left, top }}
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <div className="draft-title">{form.title(transform)}</div>
      <label className="draft-field">
        {form.field}
        <input
          ref={input}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          // Typing or picking a number replaces the suggested one.
          onFocus={(event) => event.target.select()}
          placeholder={form.placeholder}
          autoFocus
        />
      </label>
      {numbers.length > 0 && (
        <div className="draft-numbers" role="group" aria-label="Numbers in the drawing">
          {numbers.map((object) => (
            <button
              key={object.id}
              type="button"
              title={`Use ${object.label}, now ${formatDisplay(object.value as number)}`}
              // Keep the focus, and with it the selection, in the field.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insert(object.label)}
            >
              {object.label} = {formatDisplay(object.value as number)}
            </button>
          ))}
        </div>
      )}
      <div className="draft-actions">
        <button type="submit" className="draft-add">
          {form.action}
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
      {error && <div className="row-error">{error}</div>}
    </form>
  );
}
