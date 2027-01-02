# OpenGeo — UI

The web interface (React + Vite): an interactive 2D canvas, an algebra
sidebar and an input bar for definitions, all driven by the headless
[kernel](../kernel) and [renderer](../renderer) packages.

## Features

### Gallery
The 📚 button opens a window with example drawings, each with a preview. An
opened one replaces the current drawing (one undo step) and shows its
description and what to try on the canvas, until that is closed.

The drawings are the files in [src/gallery/sketches](./src/gallery/sketches).
To add one, save it from the app there and add these lines to it:

```
# title: Thales's theorem
# topic: Circles
# about: An angle inscribed in a semicircle is a right angle.
# try: Drag C along the circle: the angle stays right.
```

The topic is one of `TOPICS` in `src/gallery/sketchFiles.ts`. Also add what the
drawing claims to `CLAIMS` in `src/gallery/sketchFiles.test.ts`: `npm test` checks
it while moving the points.

### Canvas
- **Construction tools** (left toolbar): point, line, segment, circle,
  intersection, midpoint, parallel, perpendicular, rotate, homothety, slider, text — clicks
  on the canvas are translated into kernel constructions, with point
  snapping (including intersection results), rubber-band previews, and an
  instruction/hint bar. `Esc` cancels and returns to the select tool.
- **Rotate** — click the point to rotate, then the center of rotation, and
  enter the angle in a popover: a number in degrees, or any expression — a
  slider reference (`α`, or write `\alpha`), arithmetic (`2 * β + 10`) — so
  the rotation can be parametric. The rotated point follows the point, the
  center, and the angle live: drag a slider behind the angle and the point
  turns.
- **Homothety** — click the point to copy, then the center, and enter the ratio
  in the same kind of popover. Both list the numbers in the drawing (sliders,
  measurements, …) to pick from.
- **Sliders** — the slider tool declares a number slider on the canvas: a
  popover asks for the name (type it, pick a Greek letter from the menu, or
  write `\alpha`), the limits and step (preset menus — 0…180, 0…360,
  −10…10, −1…1; steps 0.01…15 — or your own numbers) and a start value. The
  step and the start value follow the limits until you set them yourself. The
  sliders appear as a box of widgets at the top-right of the canvas (label,
  track, current value); the box is **draggable** — grab its grip handle and
  move it anywhere on the canvas. Drag a slider and everything that depends
  on the number follows live — the picture changes with the slider. A whole
  drag undoes as one step; the algebra pane lists the slider with a typed
  value input (typed values are clamped to the limits and snapped to the
  step). Hidden sliders leave the canvas like hidden objects.
- **Formula boxes** — the text tool places a draggable text box on the
  canvas: type an expression — LaTeX-style (`\frac{|AB|}{|CD|}`,
  `\sqrt{2}`, `x^{2}`, `\alpha`) or plain (`|AB| / |BC|`) — and the box
  shows the rendered expression (KaTeX) **and its live value**: move a
  point and the number follows. Boxes are anchored in world coordinates
  (they stay on the figure when the view pans or zooms), drag to move (a
  whole drag undoes as one step), double-click to edit, and are saved with
  the construction. They are number objects in the algebra pane and are
  skipped by the tkz-euclide export.
- **Grid snap mode** (▦ toggle, bottom of the tool toolbar): when on, new
  mouse-created points snap to the drawn grid lines while the grid
  is finer than a unit, and to integer coordinates otherwise (a ghost ring
  previews the landing spot, and rubber-band previews end there). Typed
  coordinates are never snapped — they are deliberate.
- **Coordinate system** — adaptive two-level grid (~40px between major lines,
  each major division split into 5 lighter minor lines, GeoGebra-style) with
  axis labels on the major lines, uniform scale (circles stay
  round), fit-to-objects on load and via the ⤢ button
- **Zoom** — mouse wheel zooms around the cursor (+/− toolbar buttons)
- **Undo/Redo/Clear** — toolbar buttons (↶ ↷ 🗑) and keyboard shortcuts
  (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y). Every change is one undo step;
  a point drag undoes as a whole. Clear asks for confirmation and is
  undoable.
- **Pan** — drag empty space with the **select tool** to pan. Construction
  tools never pan: dragging with one simply cancels the click, so the view
  can't shift under a jittery click. (`Esc` returns to the select tool.)
- **Drag points** — grab a point and move it; the kernel recomputes every
  dependent object in topological order, live. **Free points** move freely;
  **points attached to a line, segment or circle** (the point tool's
  attachment) slide along their object towards the pointer — a segment
  clamps the slide to its endpoints, so the point stays on it. Other
  dependent points are fixed by their definition (the grab magnet ignores
  them); they show a `dependent` badge in the sidebar — edit their
  definition (✎) to change them. Attached points show an `on <object>`
  badge.
- **Click to select** — objects highlight on the canvas and in the sidebar;
  fat invisible hit areas make thin strokes easy to grab
- **Cursor readout** — world coordinates under the pointer

### Algebra sidebar
- **CAS commands**: `g(x) = Derivative(f)`, `Integral`, `Simplify`,
  `Expand`, `Factor` — derivatives/integrals plot automatically and stay
  reactive when the underlying objects move
- **Inline editing** — the ✎ button edits any object's definition
  (Enter saves via `kernel.update`, Esc cancels); downstream objects and CAS
  dependents recompute/re-derive automatically
- Live formatted values (points, lines, circles, functions, numbers) and
  each object's original definition
- Editable point coordinates (alternative to dragging); dependent points
  show a `dependent` badge instead — they are fixed by their definition
- **Cascade delete** — removing an object removes its dependents too
- **Nonexistent intersection points** — a missing intersection (a line
  outside a circle, parallel lines, a segment missing its circle) is listed
  dimmed with a *does not exist* note; the point reappears with a value as
  soon as the geometry intersects again
- Inline errors for invalid definitions (unknown symbols, cycles, …)

### Input bar
- **Define objects** — the input line below the canvas: type any definition
  and press Enter (or click **Add**). `A = Point(1, 2)`, `f(x) = x^2`,
  `L = Line(A, B)`, `M = Midpoint(A, B)`, `c = Circle(A, 5)`, bare
  expressions (auto-labeled), numbers — plus the full geometry vocabulary.
  `|AB|` is the pipe shorthand for a segment's length, so arithmetic reads
  naturally: `x = |AB| / |BC|`. Errors show just above the bar until the
  next successful definition.

### File operations (header)
- **Save** (💾) — downloads the construction in the native `.geo` format: one
  definition per line (`A = Point(1, 2)`, `M = Midpoint(A, B)`, …),
  human-readable and re-openable; moved free points are written with their
  current coordinates.
- **Open** (📂) — loads a `.geo` file and replaces the current construction.
  The file is validated up front, so a malformed line can never leave a
  half-loaded state; the load is a single undo step.
- **tkz-euclide** (📐) — exports the construction as LaTeX for the
  tkz-euclide package: native construction commands (midpoints, intersections,
  parallels, …) where the definition maps cleanly, computed helper points
  otherwise. Compile the downloaded `.tex` with pdflatex.

## Tech notes

- **Layout**: full-bleed canvas (definite `100dvh` app height) beside a
  scrollable algebra pane — the canvas never stretches with sidebar content.

- **Layers** (docs/architecture.md): the kernel is pure logic, the renderer
  is pure presentation math, and this package owns the DOM + interaction.
  The UI translates pointer/wheel events into kernel commands
  (`movePoint`, `define`, …) and renderer output into SVG.
- Kernel and renderer are aliased to their TypeScript **sources** in
  `vite.config.ts` → changes hot-reload in dev.
- React state is driven by `useSyncExternalStore` over the kernel's version
  counter — the kernel remains the single source of truth. Rendering is
  event-driven (kernel notify → re-render); no animation loop needed for SVG.
- Function sampling stays fast because the kernel compiles expressions once
  (~30× faster than re-parsing per call).

## Development

```bash
npm run dev    # vite dev server (binds all interfaces)
npm run build  # type-check + production build
```