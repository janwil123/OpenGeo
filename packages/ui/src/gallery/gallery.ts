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
 * The example drawings of the gallery: the `.geo` files in `sketches/`, which
 * are ordinary construction files with the gallery's texts in comments:
 *
 *     # title: Thales's theorem
 *     # topic: Circles
 *     # about: An angle inscribed in a semicircle is a right angle.
 *     # try: Drag C along the circle: the angle stays right.
 *
 * To add one, save a drawing from the app there and write these lines into it.
 */

/** The sections of the gallery, in the order shown. */
export const TOPICS = [
  'Triangles',
  'Circles',
  'Quadrilaterals',
  'Lines and points',
  'Constructions',
  'Moving pictures',
] as const;

export interface Sketch {
  /** The file name without its extension. */
  id: string;
  title: string;
  topic: string;
  /** What the drawing shows. */
  about: string;
  /** What to do with it. */
  tryThis: string;
  /** The whole file. */
  source: string;
}

function parseSketch(path: string, source: string): Sketch {
  const field = (name: string): string =>
    new RegExp(`^# ${name}: (.+)$`, 'm').exec(source)?.[1].trim() ?? '';
  return {
    id: path.replace(/^.*\/|\.geo$/g, ''),
    title: field('title'),
    topic: field('topic'),
    about: field('about'),
    tryThis: field('try'),
    source,
  };
}

const files = import.meta.glob<string>('./sketches/*.geo', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const SKETCHES: Sketch[] = Object.entries(files)
  .map(([path, source]) => parseSketch(path, source))
  .sort((a, b) => a.title.localeCompare(b.title, 'en'));
