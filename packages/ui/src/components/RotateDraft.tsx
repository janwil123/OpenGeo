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
 * The rotate declaration popover: after the rotate tool has collected the
 * point and the center of rotation, this asks for the angle — a number or
 * any expression (a slider reference like `α`, arithmetic, …) — and
 * defines `Rotate(point, center, angle)`. The rotated point is reactive:
 * moving the point, the center, or a slider behind the angle moves it.
 */

import { useState } from 'react';
import { kernel } from '../kernelStore';
import { resolveLatexGreeks } from '../latex';

/**
 * The angle popover of the rotate tool, opened at `position` (px, within
 * the canvas panel) after the two points are placed. Enter (or the button)
 * defines the rotation; Esc (anywhere) cancels.
 */
export function RotateDraft({
  position,
  size,
  point,
  center,
  onDone,
}: {
  /** Click position (px, within the canvas panel) the popover opens at. */
  position: { x: number; y: number };
  /** Canvas panel size (px), to keep the popover inside it. */
  size: { width: number; height: number };
  /** Expression reference of the point to rotate. */
  point: string;
  /** Expression reference of the center of rotation. */
  center: string;
  /** Close the popover — after adding or cancelling. */
  onDone: () => void;
}) {
  const [angle, setAngle] = useState('45');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    try {
      // LaTeX-style names resolve anywhere in the expression
      // (`2 * \alpha + 10` → `2 * α + 10`); the kernel validates.
      const angleExpr = resolveLatexGreeks(angle.trim());
      kernel.define(`Rotate(${point}, ${center}, ${angleExpr})`);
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
      <div className="draft-title">
        Rotate {point} around {center}
      </div>
      <label className="draft-field">
        Angle (degrees — a number or expression)
        <input
          value={angle}
          onChange={(event) => setAngle(event.target.value)}
          placeholder="45, α or \alpha, 2 * \beta + 10"
          autoFocus
        />
      </label>
      <div className="draft-actions">
        <button type="submit" className="draft-add">
          Rotate
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
      {error && <div className="row-error">{error}</div>}
    </form>
  );
}