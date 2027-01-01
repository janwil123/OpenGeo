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
 * The tkz-euclide probe construction: a fixed kernel construction that
 * exercises every output path of the exporter — native tkz constructions
 * for the whole vocabulary, computed-coordinate fallbacks, skipped kinds
 * (functions, numbers), and nonexistent intersections.
 *
 * `scripts/verify-tkz.sh` exports it to LaTeX and compiles it with
 * tectonic against the offline mini-bundle (`.tools/bundle`). A failed
 * compile — or a missing expected command — means the exporter regressed,
 * the bundle is incomplete, or tkz-euclide changed under us. The package
 * set the probe needs *is* the mini-bundle's content: the exporter's
 * vocabulary is fixed, so regenerating the bundle after exporter changes
 * keeps everything offline and deterministic.
 *
 * Usage: node scripts/tex-probe.mjs [outfile] [square|arc-dot]   (default: construction.tex square)
 *
 * Note the ordering: every explicitly labelled object is defined before
 * the intersections, because a bare two-point `Intersection(...)` also
 * creates an auto-labelled second point, which must not collide with the
 * labels below.
 */

import { writeFileSync } from 'node:fs';
import { Kernel, LINE_COLORS, LINE_DASHES, LINE_WIDTHS } from '../packages/kernel/dist/index.js';
import { toTkzEuclid } from '../packages/renderer/dist/index.js';

const kernel = new Kernel();

// Free points.
kernel.define('A = Point(0, 0)');
kernel.define('B = Point(6, 0)');
kernel.define('C = Point(6, 4)');
kernel.define('D = Point(0, 4)');
kernel.define('R = Point(3, 0)');
kernel.define('R2 = Point(10, 0)');
kernel.define('Q = Point(-2, 3)');
kernel.define('P = Point(2, 5)');
kernel.define('M0 = Point(3, 1)');

// A dragged label: Q's label is dragged up-left on the canvas, so the
// export must carry the drag's pt offset (the compile gate checks for
// it — exercises the dragged-label \node path).
kernel.setLabelOffset('Q', { dx: -20, dy: -20 });

// Segments: native (labelled endpoints) and fallback (anonymous endpoints).
kernel.define('s1 = Segment(A, B)');
kernel.define('s2 = Segment(B, C)');
kernel.define('s3 = Segment(Point(-1, -1), Point(0, 0))');

// Lines.
kernel.define('L1 = Line(A, B)');
kernel.define('L3 = Line(Q, C)');
kernel.define('L4 = Line(Q, R)');

// Derived lines: through a point of a line and of a segment.
kernel.define('par = Parallel(L1, Q)');
kernel.define('perp = Perpendicular(L1, P)');
kernel.define('perpS = Perpendicular(s2, P)');
kernel.define('parS = Parallel(s2, Q)');

// Point constructions.
kernel.define('bis = Bisector(A, B, C)');
kernel.define('M = Midpoint(A, C)');
kernel.define('Ms = Midpoint(s1)');
kernel.define('inc = Incenter(A, B, C)');
kernel.define('circ = Circumcenter(A, B, C)');
kernel.define('rot = Rotate(C, A, 30)');
kernel.define('v = Slider(30, 0, 360, 1)');
kernel.define('rot2 = Rotate(C, A, v)'); // slider-driven angle, as a macro
kernel.define('hom2 = Homothety(C, A, -v / 20 + 1)');
kernel.define('cv = Circle(C, v / 60)');
kernel.define('pv = Point(v / 10, sqrt(v))');
kernel.define('hom = Homothety(C, A, -1/3)');
kernel.define('ProjA = Projection(P, L1)');
kernel.define('ProjB = Projection(P, s2)');

// Angle marks: an arc with its value (both orientations, and dragged), and
// a right angle.
kernel.define('ang1 = Angle(B, A, C)');
kernel.define('ang2 = Angle(D, A, C)');
kernel.setLabelOffset('ang2', { dx: 10, dy: -10 });
kernel.define('ang3 = Angle(A, B, C)');
kernel.define('ang4 = Angle(M0, A, B)'); // a short arc
kernel.define('α_1 = Angle(C, A, D)'); // names with small letters
kernel.define('γ_ab = Angle(P, A, B)');
kernel.define('A_1 = Point(9, 2)');
kernel.define('β_23 = Point(9, 3)');
kernel.setAngleStyle('ang1', { mark: 'triple-tick', label: 'none' });
kernel.setLineStyle('ang1', { width: 'thick', color: 'red' });
kernel.setAngleStyle('ang2', { mark: 'tick', radius: 76 });
kernel.setAngleStyle('α_1', { mark: 'double-arc', label: 'name' });
kernel.setLineStyle('α_1', { color: 'blue' });
kernel.setAngleStyle('γ_ab', { label: 'name', radius: 56 });
kernel.setLineStyle('ang3', { width: 'thick', color: 'red' });
// Labels in the user's own words: every font they can need, in every size.
const ownLabels = [
  "90° − 2α_1'",
  'x^{90°−β}·AB×2±1÷3 ≤≥≠≈∞∠⊥∥√~|a|*',
  'given_{angle} nõu 5% & #_^, a:b <c> [d] (e);!?/="@`',
  '\\frac{\\alpha_{1x}^{2°}-given_β}{2\\pi·3}',
  'x^{a±b≤|c|·∞√*ABC}_{ABC given γ}',
];
ownLabels.forEach((text, i) => {
  kernel.define(`W_${i} = Angle(B, A, C)`);
  kernel.setAngleStyle(`W_${i}`, { text });
});
kernel.define('right1 = Angle(Point(6, 0), Point(5, 0), Point(5, 1))');

// Circles: through a point, by radius, and through three points.
kernel.define('c = Circle(A, R)');
kernel.define('c2 = Circle(B, R2)');
kernel.define('c3 = Circle(C, 1.5)');
kernel.define('c4 = Circle(Point(1, 7), 0.5)');
kernel.define('c5 = Circle(A, B, C)');

// Skipped kinds (exported as comments).
kernel.define('f(x) = x^2');
kernel.define('r = 2.5');

// Intersections last (see the note above).
kernel.define('X = Intersection(L1, L3)'); // line∩line
kernel.define('Y = Intersection(par, L3)'); // line∩line on a derived line
kernel.define('U = Intersection(s1, s2)'); // segment∩segment (they share B)
kernel.define('V = Intersection(L4, c)'); // line∩circle, two points
kernel.define('T = Intersection(L1, c)[1]'); // through the center: coordinates
kernel.define('J = Intersection(c, c2)'); // circle∩circle, two points
kernel.define('W = Intersection(L3, c)'); // misses the circle: nonexistent
kernel.define('Z = Intersection(s1, L3)'); // misses the segment: nonexistent

// Line styles: every type, width and color, every drawing command.
const styled = ['s1', 's2', 's3', 'L1', 'L3', 'par', 'c', 'c2'];
LINE_COLORS.forEach((color, i) => {
  kernel.setLineStyle(styled[i], {
    color,
    dash: LINE_DASHES[i % LINE_DASHES.length],
    width: LINE_WIDTHS[(i + 1) % LINE_WIDTHS.length],
  });
});

const objects = kernel.listObjects();
const outfile = process.argv[2] ?? 'construction.tex';
writeFileSync(outfile, toTkzEuclid(objects, { rightAngleStyle: process.argv[3] ?? 'square' }));
console.log(`probe: ${objects.length} objects exported to ${outfile}`);