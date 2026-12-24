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
import * as pdfjs from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// pdf.js renders the compiled PDF to a canvas — pure JavaScript, so the
// preview works in the browser and inside Electron alike (Electron has no
// built-in PDF viewer plugin).
pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

/**
 * Renders the first page of a PDF into a canvas, fit to the available
 * width. Re-renders whenever `data` changes; a superseded render is
 * discarded (the `data` identity changes on every compile).
 */
export function PdfPreview({ data }: { data: Uint8Array }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjs.PDFDocumentLoadingTask | null = null;
    setError(null);
    void (async () => {
      try {
        // pdf.js may take ownership of the buffer — hand it a copy.
        loadingTask = pdfjs.getDocument({ data: data.slice() });
        const doc = await loadingTask.promise;
        if (cancelled) return;
        const page = await doc.getPage(1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context) return;
        const base = page.getViewport({ scale: 1 });
        const available =
          canvas.parentElement?.clientWidth || canvas.clientWidth || 400;
        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({
          scale: ((available - 16) / base.width) * dpr,
        });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = `${Math.ceil(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.ceil(viewport.height / dpr)}px`;
        await page.render({ canvas, viewport }).promise;
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        void loadingTask?.destroy();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data]);

  if (error !== null) {
    return <div className="pdf-error">Could not render the PDF: {error}</div>;
  }
  return <canvas ref={canvasRef} className="pdf-canvas" />;
}