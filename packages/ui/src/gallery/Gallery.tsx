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

import { memo, useEffect, useMemo, useRef } from 'react';
import { Kernel, loadConstruction } from 'kernel';
import { fitToObjects, renderObjects, type Size } from 'renderer';
import { PrimitiveShape, drawingStyle } from '../components/PrimitiveShape';
import { SKETCHES, TOPICS, type Sketch } from './sketchFiles';
import './Gallery.css';

/** The window with the example drawings; choosing one opens it. */
export function Gallery({
  onOpen,
  onClose,
}: {
  onOpen: (sketch: Sketch) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="gallery"
      aria-labelledby="gallery-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // The dialog itself is only hit outside its content: on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="gallery-content">
        <header className="gallery-header">
          <div>
            <h2 id="gallery-title">Gallery</h2>
            <p>
              Open a drawing to explore it or to build on it. It replaces the current one; undo
              brings that back.
            </p>
          </div>
          <button type="button" className="gallery-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="gallery-body">
          {TOPICS.map((topic) => (
            <section key={topic}>
              <h3>{topic}</h3>
              <div className="gallery-grid">
                {SKETCHES.filter((sketch) => sketch.topic === topic).map((sketch) => (
                  <button
                    key={sketch.id}
                    type="button"
                    className="gallery-card"
                    onClick={() => onOpen(sketch)}
                  >
                    <Thumbnail source={sketch.source} />
                    <strong>{sketch.title}</strong>
                    <span>{sketch.about}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}

/** Drawn at this size, in canvas pixels, and then scaled down. */
const THUMBNAIL_SIZE: Size = { width: 480, height: 320 };

/** A drawing without its labels, which would be too small to read. */
const Thumbnail = memo(function Thumbnail({ source }: { source: string }) {
  const objects = useMemo(() => {
    const kernel = new Kernel();
    loadConstruction(kernel, source);
    const all = kernel.listObjects();
    const viewport = fitToObjects(all, THUMBNAIL_SIZE, 0.06);
    if (!viewport) return [];
    const rendered = renderObjects(all, viewport, THUMBNAIL_SIZE, {
      evalFunction: (object, x) => kernel.evalFunction(object.id, x) as number,
    });
    // Points on top, as on the canvas.
    return rendered.sort((a, b) => Number(a.kind === 'point') - Number(b.kind === 'point'));
  }, [source]);

  return (
    <svg
      className="gallery-thumbnail"
      viewBox={`0 0 ${THUMBNAIL_SIZE.width} ${THUMBNAIL_SIZE.height}`}
      aria-hidden="true"
    >
      {objects.map(({ id, lineStyle, primitives }) => (
        <g key={id} className="object" style={lineStyle && drawingStyle(lineStyle)}>
          {primitives
            .filter(({ type }) => type !== 'label')
            .map((primitive, i) => (
              <PrimitiveShape key={i} primitive={primitive} />
            ))}
        </g>
      ))}
    </svg>
  );
});
