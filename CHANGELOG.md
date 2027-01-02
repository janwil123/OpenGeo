# Changelog

All notable changes to OpenGeo are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.17] - 2027-01-02

### Added

- **Gallery** — 30 example drawings with descriptions: theorems about triangles,
  circles, quadrilaterals and lines, compass-and-straightedge constructions, and
  pictures that move with a slider. Open one to explore it or to build on it.

### Changed

- **Opening a file** fits the view to the drawing.
- **Fitting the view** ignores hidden objects.

## [0.1.16] - 2027-01-01

### Changed

- **tkz-euclide 5.13c** compiles the preview, instead of the version from 2022,
  and drawings have its default style: thinner lines, smaller points and gray
  circles. Circles are gray on the canvas, too, unless they have a color. The
  compile service needs the updated TeX bundle (`./deploy/deploy-compile.sh`).
- **Point labels** are straight below their points unless dragged, on the
  canvas and in the export, as is the default in tkz-euclide 5.
- The line widths in the export are now 0.1, 0.2, 0.6 and 1pt.

### Fixed

- **Point labels** are in the same place in your document as in the preview,
  if it uses tkz-euclide 5, too. They were shifted to the left.

## [0.1.15] - 2027-01-01

### Added

- **Homothety** — `Homothety(point, center, ratio)`, and a tool for it among the
  point tools: click the point, then the center, and enter the ratio. The
  popover, also of the rotate tool, offers the numbers in the drawing.
- **Your own angle labels** — besides its value or name, an angle can be
  labelled with any text, such as `2α`, `β_1`, `π/2` or `\frac{\pi}{3}`.
  Several angles can have the same one. Greek letters can be typed by name
  (`alpha`) or picked.
- **Sliders in the tkz-euclide export** — a slider becomes a macro such as
  `\def\sliderk{2}` that homotheties, rotations, radii and coordinates refer
  to, also in expressions, so that the exported drawing can be changed by
  editing one number.

### Changed

- **New sliders** get a step and a start value that suit the chosen limits,
  instead of always 1 and 45, and any step can be typed in.
- **Clicked points are marked** until the construction they are for is complete,
  and the angle tool previews the arms.
- **Right angles** have the same choices as other angles: the right-angle
  symbol without a label is only the default. They can be labelled, also with
  90°, and marked with arcs or ticks instead.
- The export writes degrees as `^{\circ}`. The compile service needs the
  updated TeX bundle (`./deploy/deploy-compile.sh`).

## [0.1.14] - 2026-12-31

### Added

- **Line types, widths and colors** — lines, segments, circles and function
  graphs can be solid, dashed, dotted or dash-dotted, in four widths and
  eight colors. Set them in the right-click menu or from the line sample in
  the algebra pane. They are saved with the construction and carried over to
  the tkz-euclide export.
- **Angle labels and marks** — a measured angle can show its value, its name
  or no label, and be marked with one, two or three arcs, or with one, two or
  three ticks across the arc, to show which angles are equal. A slider
  sets the size of the arc; a large one goes around the label. The mark can
  have a width and a color, too. Set in the same places as the line styles.

### Changed

- Drawings are black by default, as in the export. Hovered and selected
  objects get a glow and keep their own color.
- Points are drawn on top of lines.

### Fixed

- **Circles with a given radius** — a drawing with `Circle(A, 2)` could not
  be compiled in the tkz-euclide pane.
- **Small measured angles** — nor could drawings with one, or with any
  measured angle when zoomed in far.
- **Names with subscripts or Greek letters** — nor could drawings with
  points called `A_1` or `α`.
- **Compilation errors** show the actual error instead of font warnings.

## [0.1.13] - 2026-12-30

### Added

- **Right-angle marks** — a measured angle of 90° gets the standard mark
  instead of an arc with its value: a small square, or an arc with a dot,
  selectable in the settings (⚙).
- **Angle marks in the tkz-euclide export** — measured angles used to be left
  out; they are now drawn as on the canvas, with the same size, value and
  right-angle style.

### Changed

- **Order of intersection points** — `Intersection(a, b)[1]` and `[2]` were
  numbered by their angle on the circle, so a small drag could swap them.
  They now follow the line from its first point to its second; for two
  circles, first the point to the right of the line between the centers.
  When a segment reaches only one of the points, that one keeps its number.
  Saved files carry a `# format 2` line; older files are converted on
  loading. (Hand-written files without that line count as old ones.)

### Fixed

- **Saved files that could not be opened again** — after renaming a point
  used in `|AB|`; after renaming or deleting auto-labelled objects; after
  redefining an object in terms of a newer one; and while an intersection
  was missing or the geometry was degenerate.
- **Dragging through degenerate positions** — e.g. a circle's third point
  into line with the other two left the construction half-updated. The
  circle now disappears until the geometry recovers.
- **Redefinitions are all-or-nothing** — one that a dependent object cannot
  follow is refused without changing anything.
- **Renaming** — renaming an object `x` also rewrote coordinates (`A.x`),
  and renaming to a function's variable changed the function's meaning; the
  latter is now refused.
- **Line∩circle in the tkz-euclide export** — could draw the wrong one of
  the two points for segments, parallels, perpendiculars and bisectors, and
  (now exported as coordinates) for lines through the circle's center.
- **Hidden objects** — no longer attract clicks of the construction tools,
  and are no longer drawn in the tkz-euclide export.

## [0.1.12] - 2026-12-30

### Security

- **TeX injection through `.geo` files** — a bare carriage return hidden in
  a definition ended the `%` comment it is exported in, so the rest ran as
  TeX, which can read and write files. The preview compiles automatically:
  opening a malicious file was enough, in the desktop apps too. Definitions
  with control characters are now rejected, and the exporter strips them.
- **Compile service sandbox** — the VPS service ran TeX from the internet
  unsandboxed. Every compile now runs under bubblewrap, without network or
  access to other files; the service moved out of the web root, can no
  longer write to its own code, and limits its queue, request rate, memory
  and CPU. **Existing deployments must be migrated** — see
  `deploy/README.md`.
- **Dev server** — listens on localhost only (`OPENGEO_DEV_HOST` overrides
  it), and its compile endpoint refuses cross-origin requests.

### Changed

- **Label placement — canvas and tkz-euclide now agree** — the canvas
  default label spot moved from above-right to **below-right**, matching
  tkz-euclide's default point-label placement (`label style` is
  `below right`). The tkz export also follows labels the user dragged on
  the canvas: untouched labels stay in the bulk `\tkzLabelPoints` (tkz's
  default), while a dragged label is exported as a TikZ node at the
  drag's offset from the point —
  `\node[label style] at ($(P)+(Xpt,Ypt)$) {$P$};`. The offset is the
  user's drag (not the total on-canvas position), converted
  world-faithfully at the current viewport scale (the UI feeds the canvas
  scale to the exporter), so the label moves exactly as far as the drag
  says, relative to the geometry, and linearly with it. The anchor stays
  `label style`'s default (below right), keeping the placement smooth —
  no snapping between directions. The pt values can be fine-tuned by
  editing the generated source. Dragged labels keep their drag distance
  when a construction is reloaded.

### Fixed

- **tkz-euclide intersection point ordering** — line∩circle and
  circle∩circle intersections bound `\tkzGetFirstPoint`/`\tkzGetSecondPoint`
  following tkz-euclide's own point order instead of the kernel's
  polar-angle order. The two conventions disagree in roughly a third of
  all configurations — established by compiling probe figures with the
  bundled tkz-euclide and cross-checked against the manual's
  §19.2.5/§19.3.3 — so the compiled drawing labelled points differently
  from the canvas. The exporter now maps explicitly, including the
  degenerate line-through-centre case, where tkz-euclide makes the
  point on the centre's side towards the line's second point the
  *second* one.

## [0.1.11] - 2026-12-24

### Fixed

- **Windows desktop compilation** — tectonic 0.17.0 parses `--bundle`
  as a URL first, so a Windows drive-letter path (`C:\...`) is taken
  for scheme `c:` and rejected as an invalid bundle without ever
  touching the filesystem (reproduced with the release binary; not a
  Wine artifact — the same on real Windows). The compile core now
  passes the bundle as a `file://` URL, which tectonic turns back into
  a native path on every platform.
- **Desktop compile bridge (sandboxed preload)** — the preload script
  compiled to ESM, but Electron's *sandboxed* preload scripts must be
  CommonJS: the bridge never loaded, and the pane's fetch fallback cannot
  work from a `file://` origin ("Failed to fetch"). The preload is now
  `src/preload.cts` → `dist/preload.cjs` (CommonJS). The pane also
  reports this situation explicitly instead of a bare fetch error, and
  fetch failures now name the URL they failed on.
- **Tool-group flyout clipping** — the hover flyout's `max-width` (140px)
  was too small once the point group grew to seven tools: the last flyout
  buttons were cut off by `overflow: hidden`. The flyout is now wide
  enough for the largest group (240px).

### Added

- **tkz-euclide preview pane** — a collapsible pane next to the algebra
  sidebar shows the LaTeX/TikZ export of the current construction live
  (recomputed, debounced, whenever the drawing changes) and downloads it
  as `construction.tex` via its Save button. The former 📐 tkz-euclide
  export button in the toolbar is replaced by this pane.
- **Native tkz-euclide constructions for `Parallel`/`Perpendicular` on
  segments and derived lines** — the exporter previously fell back to
  computed coordinates unless the base was a plain `Line(A, B)`. It now
  builds the native `\tkzDefLine[parallel|perpendicular=through P](…)`
  construction through the base's endpoint (or helper) points, so a
  perpendicular to a segment or to another parallel/perpendicular line
  exports as a real tkz construction.
- **Native tkz-euclide construction for three-point circles** —
  `Circle(A, B, C)` now defines the circumcenter with
  `\tkzDefTriangleCenter[circum](A,B,C)` and draws the circle through the
  first point around it, instead of falling back to a computed center and
  a radius circle.
- **Organised tkz-euclide output** — the `tikzpicture` body is now
  structured in three sections: declarations of the free points, then the
  declarations of the dependent objects (in topological order), then the
  drawing commands.
- **Native `\tkzInter**` for all intersection bases** — line∩line and
  line∩circle intersections resolve their base line through the same
  mechanism as parallel/perpendicular: segments and derived lines
  (Parallel/Perpendicular) now export as `\tkzInterLL`/`\tkzInterLC`
  through the base's supporting-line points instead of falling back to
  computed coordinates.
- **Native tkz-euclide construction for `Rotate`** — rotated points now
  export as `\tkzDefPointBy[rotation= center O angle N](A)` instead of a
  coordinate dump. The angle may be a numeric literal or a slider (whose
  current value is inlined — the export is a static snapshot); angles that
  are expressions still take the fallback.
- **Angle bisector tool** — a new tool in the line group: click three
  points in order — for the bisector of ∠ABC click A, then B (the
  vertex), then C — and it defines `Bisector(A, B, C)`, the line through
  the vertex halving ∠ABC. The kernel function rejects collinear points and a
  vertex on an arm; the bisector is fully reactive. In the tkz-euclide
  export it is a native construction — the line through the vertex and
  `\tkzDefTriangleCenter[in]` of the triangle — and other
  constructions (intersections, parallels, perpendiculars) build on it
  natively.
- **Incenter and circumcenter tools** — two new tools in the point group:
  click the three vertices of a triangle (A, B, C in order) and they
  define `Incenter(A, B, C)` / `Circumcenter(A, B, C)` — the centers of
  the inscribed / circumscribed circle. Both are reactive kernel
  geometry (collinear vertices are rejected) and export natively as
  `\tkzDefTriangleCenter[in|circum](A,B,C)`.
- **Perpendicular projection tool** — a new tool in the point group:
  click a line or segment, then a point, and it defines
  `Projection(P, L)` — the foot of the perpendicular from the point onto
  the line's supporting line (a segment contributes its supporting line;
  no clamping — that is the separate `Foot` attachment semantics). New
  kernel function, reactive, either argument order. In the tkz-euclide
  export it is the direct native construction
  `\tkzDefPointBy[projection=onto A--B](P) \tkzGetPoint{F}`.
- **Consolidated segment drawing** — instead of one `\tkzDrawSegment`
  per object, all segments are drawn by a single tkz-euclide plural
  command, `\tkzDrawSegments(A,B C,D …)` (space-separated pairs), in
  kernel order; fallback segments join the same command through their
  helper points.
- **TeX verification toolchain** (foundation for the unified tectonic
  integration across dev, VPS and desktop) —
  - `scripts/get-tectonic.sh` — installs the pinned tectonic 0.17.0
    static binary into the gitignored `.tools/` directory (survives
    container restarts; system package managers never touch it).
  - `scripts/build-tex-bundle.sh` — builds the offline mini-bundle
    (`.tools/bundle`): the exact tectonic package tree the exporter
    needs, plus the `SHA256SUM` manifest `--bundle` directories require.
    Verified to compile fully offline (no network, no cache).
  - `scripts/tex-probe.mjs` — a fixed 41-object construction exercising
    every exporter output path: all native constructions, fallbacks,
    skipped kinds and nonexistent intersections.
  - `scripts/verify-tkz.sh` — end to end: builds kernel/renderer,
    exports the probe, compiles it offline on a cold cache (~2 s), and
    asserts the expected native commands are present (catches exporter
    regressions and tkz-euclide bundle drift).
- **Live compiled tkz-euclide preview** — the tkz-euclide pane now shows
  the *rendered* construction (pdf.js canvas of the tectonic-compiled
  PDF) next to the source view, with compile status and the toolchain
  error log on failure. Backed by a new shared `compile` package
  (`compileTex()` — one implementation for all environments), a Vite
  dev middleware (`POST /api/compile`, also on `vite preview`), and an
  environment-switching UI client (Electron IPC bridge when present,
  `fetch('/api/compile')` otherwise). Compiles are debounced behind the
  source update and cached by source hash.
- **VPS compile service** — `deploy/compile-service.mjs`: the production
  counterpart of the dev middleware (same protocol, same compile core),
  with a concurrency limit and fail-fast toolchain checks. Ships with a
  systemd unit (`deploy/opengeo-compile.service`), a deploy script
  (`deploy/deploy-compile.sh` — service + core + pinned binary + bundle),
  the Caddy reverse-proxy for `/api/compile*`, a `deploy.sh --verify`
  gate, and full setup docs. The toolchain is a pinned artifact, not a
  system package — OS updates never touch it.
- **Desktop tkz-euclide preview** — the Electron shell completes the
  unified toolchain: a preload compile bridge (`window.opengeo.compile`)
  and a main-process IPC handler running the same shared compile core;
  the pinned tectonic binary and the platform-independent mini-bundle
  ship as extra resources (staged in `build/resources/tectonic/`), while
  dev mode uses the repo's `.tools/`. `scripts/get-tectonic.sh` is now
  cross-platform (Linux/macOS/Windows release assets) and the desktop CI
  workflow stages the toolchain before packaging.

## [0.1.10] - 2026-12-23

### Added

- **Segment∩segment intersections** — `Intersection(s1, s2)` is now
  supported, and the intersection tool accepts two segments. Like every
  other intersection it is dynamic: the meeting point is computed on the
  two supporting lines and kept only while it lies on *both* segments —
  a definition on segments that do not meet right now is recorded as a
  nonexistent point and springs to life as soon as the geometry is moved
  into contact (and disappears again when they move apart). Collinear
  (overlapping) segments have no unique meeting point and report none,
  matching the parallel-lines behaviour.
- **Right-click menus for canvas overlays** — right-clicking a formula
  box or a slider widget now opens the object menu (Rename / Hide / Delete)
  instead of the browser's native one, like every SVG object. Hiding works
  as usual (the box/widget disappears from the canvas and can be shown
  again from the algebra pane); a right-click no longer starts a slider or
  box drag.

## [0.1.9] - 2026-12-23

### Added

- **Area tool** (`Area`), in the Measure group next to Length and Angle,
  with two modes chosen by the first click:
  - **Circle mode** — click a circle and its area (π·r²) is measured in
    one step (`Area(c)`).
  - **Polygon mode** — click a point to start a polygon, keep clicking the
    next vertices, and click the first point again to close it (at least
    three vertices): `Area(A, B, C, ...)`.
  Area objects are reactive (moving a vertex or a circle's defining points
  updates the value), serializable with the construction, and listed in the
  algebra panel. The canvas fills the measured region — a disc for a circle,
  a polygon for vertices — and shows the value inside; the label can be
  dragged like any other measurement mark. The kernel gains an `Area`
  geometry function (shoelace formula, unsigned) and an `area` measurement
  kind; the renderer draws the new filled primitives. While a polygon is
  being built, its full outline — every edge between the clicked vertices
  plus the rubber-band edge to the cursor — stays visible as a dashed
  preview until the polygon is complete.

## [0.1.8] - 2026-12-22

### Added

- **Settings menu with display precision control.** Click the gear icon
  (⚙️) in the top-right corner to open a dropdown menu where you can select
  the display precision (0–5 decimal places) for all numeric values shown
  in the application. The setting persists across sessions (stored in
  localStorage). Display precision affects:
  - Coordinates and values in the algebra sidebar
  - Length and angle measurements on the canvas
  - Slider values
  - Formula box live values
  New files: `packages/ui/src/settingsStore.ts` (settings state management
  with localStorage persistence), `packages/ui/src/format.ts` (UI-level
  formatting wrappers), `packages/ui/src/components/SettingsMenu.tsx`
  (dropdown menu component). Kernel formatting functions now accept an
  optional `decimals` parameter (default: 2) for backward compatibility.

### Changed

- **Toolbar reorganized into logical groups.** The left toolbox now has 6
  main items instead of 12+ individual tools, making it more compact and
  fitting better on smaller screens:
  - **Select** (standalone)
  - **Point group**: Point, Midpoint, Intersection, Rotate
  - **Line group**: Segment, Line, Parallel, Perpendicular
  - **Circle group**: Circle, Circle-through-3-points
  - **Text/Parametric group**: Text, Slider
  - **Measure group**: Length, Angle
  Groups expand on hover to reveal additional tools. The active tool is
  shown on the group button when collapsed. Flyout width increased to
  accommodate up to 4 items without partial display.

## [0.1.7] - 2026-12-22

### Added

- **Arithmetic on lengths — pipe notation.** `|AB|` is a segment's length:
  two point labels expand to `Distance(A, B)`, a single label to
  `Distance(s)` (e.g. a segment). Usable anywhere an expression is
  accepted — `x = |AB| / |BC|` in the input bar, `f(t) = |AB| * t`,
  `kernel.evaluate('|AB|')` — with full reactivity (move a point, the
  number follows) and save/load; definitions keep the notation you typed.
- **Formula boxes on the canvas.** The text tool places a draggable text
  box anchored in world coordinates: type an expression — LaTeX-style
  (`\frac{|AB|}{|CD|}`, `\sqrt{2}`, `x^{2}`, Greek names) or plain
  (`|AB| / |BC|`) — and the box shows the rendered expression (KaTeX) and
  its **live value**: move a point and the number follows. Double-click to
  edit; dragging moves the box (a whole drag undoes as one step); hidden
  boxes leave the canvas. Boxes are number objects — saved with the
  construction, listed in the algebra pane — and are skipped by the
  tkz-euclide export. New kernel API `defineText(expression, anchor)` /
  `setTextAnchor(idOrLabel, anchor)`; anchors serialize as `# textAnchor`
  directives.

### Changed

- Numbers shown on screen are rounded to two decimals — coordinates, line
  equations, radii, computed values and the slider widgets. Full precision
  stays internal: serialization, the kernel and the tkz-euclide export keep
  every significant digit.

## [0.1.6] - 2026-12-22

### Added

- **Rotated points** — new vocabulary function `Rotate(point, center,
  degrees)`: rotates a point around a center by an angle in degrees
  (counterclockwise positive, any finite angle). The result is fully
  reactive — moving the point, the center, or a slider behind the angle
  moves the rotated point, which makes parametric angular constructions
  possible (`Rotate(A, O, α)` with a slider `α`).
- **Rotate tool** (toolbox): click the point to rotate, then the center of
  rotation, and enter the angle in a popover — a number in degrees or any
  expression (a slider reference, arithmetic). LaTeX-style names resolve to
  Greek letters anywhere in the input (`\alpha` → α, as in the slider's
  name field). The rotated point is auto-labelled; `Esc` cancels.
- **Sliders — parametric numbers.** New vocabulary function
  `Slider(value, min, max, step)` declares a number object with a
  user-controlled value (all arguments plain literals — a slider is free,
  without dependencies, so recomputation never overwrites it). New kernel
  API `setSliderValue(idOrLabel, v)`: clamps to the limits, snaps to the
  step grid, recomputes everything downstream — one undo step. Geometry
  that depends on a slider follows it live: drag the slider, the picture
  changes. Sliders serialize from their current value (a dragged slider
  survives save/load), and rename/hide/delete/undo work like for any other
  object.
- **Slider tool** (toolbox): click the canvas to declare a slider — a
  popover asks for the name, the limits and step (preset menus: 0…180,
  0…360, −10…10, −1…1; steps 0.1…15 — or your own numbers) and a start
  value (`Esc` cancels).
- **Slider widgets on the canvas**: every slider appears as a control in a
  box at the top-right of the canvas (label, track, current value), and the
  box is **draggable** — grab its grip handle and move it anywhere on the
  canvas (the position is kept for the session). Dragging a slider changes
  its value live; a whole drag undoes as one step. The widgets are a canvas
  overlay, so their pointer events never pan or drag the construction.
- The algebra pane lists sliders with a **typed value input** — type an
  exact value; it is clamped to the limits and snapped to the step.

### Changed

- The header's version badge is prefixed with `v` (e.g. `v0.1.6`), and the
  app version is served by a Vite virtual module instead of a `define`
  replacement — Vite 8 does not apply `define` to client modules in dev, so
  the badge did not work in dev mode.

## [0.1.5] - 2026-12-22

### Added

- **Points attached to an object can be moved along it.** A point placed
  on a line, segment or circle (the point tool's `Foot(...)` attachment)
  can be dragged: it slides along the object towards the pointer, staying
  on it — for a segment the slide is clamped to the endpoints, so the
  point never leaves the segment; on a circle it travels around the circle.
  The point's definition is rewritten with the new anchor (the position
  survives save/load), dependents recompute, and a whole drag undoes as
  one step. New kernel API: `moveAttachedPoint(idOrLabel, x, y)` and
  `canMoveAlong(object)`; points whose anchor references other objects,
  and other dependent points, stay fixed by their definition.
- The point tool attaches points to **segments** as well: `Foot(segment,
  x, y)` projects onto the segment with the projection clamped to its
  endpoints (new segment support in `Foot`).
- A segment can be intersected with a circle and with a line: the segment
  acts as a line — the meeting is computed on its supporting line — but
  only the points that lie *on the segment* count as existing; the others
  stay nonexistent until the segment is extended over them. The canvas
  intersection tool accepts segments (two segments are still rejected).

### Changed

- The **line tool's rubber-band preview** shows the full line through the
  first point and the cursor, clipped to the viewport — the preview looks
  like the line it will create. The segment and midpoint tools keep their
  segment preview.
- **Intersections are dynamic; intersection points can be nonexistent.**
  Following GeoGebra, an intersection that does not exist is recorded as a
  *nonexistent* point (`value: null`) instead of being rejected:
  - `Intersection(a, b)` on objects that do not meet (a line outside a
    circle, parallel lines, a segment missing its circle) creates its
    candidate points anyway — nothing is drawn for them, and they appear
    as soon as the geometry intersects again. Both candidates of a circle
    pair always exist as objects, so a point is there when a tangent
    configuration becomes a secant.
  - Moving the geometry out of intersection makes the points disappear
    from the canvas; moving it back brings them to life at their new
    positions.
  - Nonexistence propagates to dependent objects (a midpoint of a missing
    point is missing too) and recomputes to life when the point does.
    New definitions on a nonexistent point are allowed: their kind follows
    from the definition's head and they start nonexistent. Functions are
    lazy and stay definable; the renderer plots nothing for a function
    whose dependency is missing.
  - Nonexistent points are not drawn, pickable, draggable or snap targets;
    the algebra pane lists them dimmed with a *does not exist* note. They
    serialize as their indexed definition and replay as nonexistent until
    the geometry intersects. The tkz-euclide export skips them with a
    comment.

### Fixed

- Dragging a point is no longer blocked when a downstream intersection
  becomes empty: the kernel used to throw ("Index out of range" from the
  empty intersection list, "the lines are parallel") mid-recompute,
  leaving the dragged point moved but its dependents stale and the view
  un-notified.

## [0.1.4] - 2026-12-20

### Added

- The point tool attaches points to lines and circles: clicking on (or very
  close to) a line places the point *on* that line as a dependent point (the
  foot of the perpendicular from the click position — new `Foot(line, x, y)`
  construction) that follows the line when it moves; clicking a circle
  places the point on the circle (radial projection, `Foot(circle, x, y)`);
  where two lines cross, the point becomes their intersection instead.
  Existing points still take priority (no duplicates), and parallel line
  pairs fall back to the foot.
- Intersection points are now **independently named point objects**: a bare
  `Intersection(line, circle)` / `Intersection(circle, circle)` definition
  creates one point per intersection point (e.g. `F` and `G`), each defined
  as `Intersection(a, b)[1]` / `Intersection(a, b)[2]` — ordinary points
  that can be referenced, renamed, moved and deleted on their own, and that
  appear as plain point rows in the algebra pane. Previously a single list
  object (`E`) held both points, referenced as `E[1]`/`E[2]`. An
  intersection that does not exist now throws instead of creating an empty
  list object.
- Intersection point lists are ordered by the polar angle on the circle they
  lie on (counterclockwise from the positive x-direction; the first circle's
  angle for circle∩circle), so the naming (`F` = first, `G` = second) is
  stable and meaningful.
- The tkz-euclide export maps each indexed intersection point to the native
  construction (`\tkzInterLC`/`\tkzInterCC` with
  `\tkzGetFirstPoint`/`\tkzGetSecondPoint` per index) and draws all of them.
- The canvas right-click menu grows two actions next to Rename: **Delete**
  (removes the object *and everything that depends on it* — the whole
  cascade is one undo step) and **Hide**/**Show** (toggles the object's
  canvas visibility).
- Objects can be **hidden**: a hidden object is not drawn on the canvas and
  cannot be picked there (no dragging, snapping or right-click target), but
  keeps computing and its dependents keep updating. The algebra pane lists
  hidden objects dimmed with an eye toggle to show them again — and hides
  objects from there too. A measurement mark disappears together with the
  geometry it measures. The state is undoable and persisted with the
  construction as a `# hidden <label>` directive line (new kernel method
  `setHidden(idOrLabel, hidden)`).
- The header shows the app version (grey, smaller) after the OpenGeo title,
  taken from the desktop package version at build time.

## [0.1.3] - 2026-12-20

### Added

- Greek letters are valid in labels (`α = Point(1, 2)`, `g(θ) = θ^2`, …):
  the label syntax, the input parser and the `.geo` label-offset directives
  accept them, and renaming rewrites Greek references correctly (the old
  `\b`-based rewrite silently missed Greek labels).

### Changed

- Angles are auto-labelled with Greek letters (α, β, γ, …) instead of
  capitals.
- Segment lengths no longer get their own capital letter: the canvas mark
  and the algebra pane reference the segment's endpoints (`|AB| = 5`), and
  the algebra panel shows the length on the segment's own row next to its
  definition instead of a separate measurement row. Clicking a measured
  segment with the Length tool removes the mark again (toggle).
- The line/segment toolbar group defaults to the segment tool.

## [0.1.2] - 2026-12-20

### Added

- Draggable labels with the select tool: press on a label and drag to move
  it away from overlapping objects — labels take priority over points,
  points over panning ("if there is a label around, move the label; if
  there is a point, move the point; otherwise move the canvas"). Point
  name labels and measurement labels (lengths, angles) can all be moved;
  each drag is one undo step. Offsets persist in `.geo` files as
  `# labelOffset <label> <dx> <dy>` directive lines (other `#` lines stay
  comments, so old and hand-written files load unchanged).
- Measurement of lengths and angles:
  - New `Angle(p1, vertex, p2)` geometry function — the angle at `vertex`
    in degrees, [0, 180]; `Distance(segment)` measures a segment's length
    (mirroring `Midpoint(segment)`).
  - Two new canvas tools: **Length** (click a segment) and **Angle** (click
    the three points of ∠ABC in order — the vertex in the middle), with
    geometric toolbox icons.
  - Measurements are kernel objects (`Distance(s)`, `Angle(A, B, C)`) that
    stay reactive when the measured geometry moves, survive save/load, and
    are listed in the algebra panel (angles with a `°`). A bare measurement
    definition is marked on the object, so the canvas draws its mark: a
    value label at the measured segment, or an arc with the degree value at
    the vertex. Measurement values are shown rounded to two decimals —
    enough to read at a glance (coordinates keep six).

### Changed

- The ghost marker (the dashed circle showing where a new point would land)
  now appears only for the tools that actually place points — point, line,
  segment, midpoint, circle, three-point circle and angle. Tools that click
  existing objects (length, intersection, parallel, perpendicular) no longer
  show it, and the point snap-highlight is limited to the tools that use
  points.
- Production builds are split into vendor chunks (mathjs, algebrite, react)
  instead of a single 1.35 MB bundle: parallel downloads and independent
  caching of dependencies.
- The chunk size warning limit is raised to 700 kB: the mathjs vendor chunk
  (~640 kB minified) is a monolithic namespace object the parser needs in
  full (`create(all)`) and cannot be split further.
- Rolldown's direct-`eval` warning is silenced (`checks: { eval: false }`):
  the only `eval` in the bundle is inside algebrite, which compiles
  expressions that way internally and cannot be changed from here; the
  project source never uses `eval`.

## [0.1.1] - 2026-12-20

### Added

- Geometric toolbox icons: every tool now shows a small drawing of what it
  constructs instead of a text glyph — a segment as a line with two dot
  endpoints, a line extending over its points, the three-point circle with
  its three points, crossing lines for the intersection tool, and so on.

### Fixed

- Coordinates are displayed with at most 6 decimal places (previously up to
  12 significant digits, i.e. 11 decimals for values below 1). Serialization
  (`.geo` files, tkz-euclide export) keeps full precision.
- Parallel and perpendicular constructions accept segments as well as full
  lines (in either argument order); a segment contributes the direction of
  its supporting line.
- Points lying on a line can now be selected with the parallel and
  perpendicular tools: points are magnetic (within the snap radius) whenever
  the construction needs a point, and a click on a point that lies on a line
  picks that line when the construction needs a line.

## [0.1.0] - 2026-12-19

Initial release.

### Added

- Mathematical kernel (`packages/kernel`): object model, unified dependency
  graph (DAG) with topological recomputation, algebraic input language
  (`A = Point(1, 2)`, `f(x) = x^2 + A.x`, geometry vocabulary), CAS via
  algebrite (`Derivative`, `Integral`, `Simplify`, `Expand`, `Factor`),
  native line-based `.geo` save/load, and undo/redo history.
- 2D visualizer (`packages/renderer` + React UI): interactive SVG canvas with
  zoom/pan, adaptive two-level grid with grid-snap mode, object→primitive
  translation, and tkz-euclide (LaTeX) export.
- Algebra sidebar with inline definition editing and object values.
- Construction tools: point, line, segment, circle, circle through three
  points, intersection, midpoint, parallel, perpendicular — with point
  snapping, rubber-band previews, grouped toolbar and hint bar.
- Naming conventions (capitals for points, lowercase for curves), right-click
  context menu with renaming that rewrites all references.
- Free vs dependent point semantics; dragging a point recomputes everything
  downstream, with drags as single undo steps.
- Desktop applications (`build/`): Electron shell packaged with
  electron-builder — AppImage + .deb for Linux, NSIS installer + portable exe
  for Windows, built natively in CI.
- VPS deployment (`deploy/`): build + rsync script and Caddy site config.