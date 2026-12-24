# Project Roadmap

## Phase 1: The Mathematical Kernel (The "Brain") — ✅ DONE
- [x] Define Object Model (Point, Line, Circle, Function, etc.)
- [x] Implement Dependency Graph (DAG)
- [x] Implement Algebraic Parser
- [x] Unit testing for mathematical accuracy

> Implementation: `packages/kernel` — see its README for the object model, input
> language (`A = Point(1, 2)`, `f(x) = x^2`, geometry vocabulary) and reactive API.

## Phase 2: The 2D Visualizer (The "Canvas") — ✅ DONE
- [x] Implement Coordinate System (Zoom/Pan/Grid)
- [x] Build Geometric Interaction Layer (Drag/Click)
- [x] Real-time Rendering Loop

> Implementation: `packages/renderer` (headless viewport math + scene
> translation, 88 unit tests) and `packages/ui/src/components/Canvas.tsx`
> (SVG rendering, wheel-zoom, drag-pan, point dragging, click-select).

## Phase 3: Algebra & Graphing (The "Integration") — ✅ DONE
- [x] Algebra Sidebar (object list & equations)
- [x] Function Plotting Engine
- [x] CAS Integration (Symbolic Math)

> Implementation: inline definition editing in the sidebar (`kernel.update`),
> function plotting via the renderer's sampling (asymptote-aware), and CAS
> through algebrite: `Derivative`, `Integral`, `Simplify`, `Expand`,
> `Factor` — reactive via placeholder substitution (see the kernel README).
> *Future:* Solve/Roots (algebrite's output needs more normalization),
> LaTeX rendering (KaTeX).

## Additional Features (beyond the original roadmap)
- [x] Construction tools on the canvas: point, line, segment, circle,
      intersection, midpoint, parallel, perpendicular — with point snapping,
      rubber-band previews and a hint bar
- [x] Grid-snap mode (▦): points snap to the drawn grid lines when
      the grid is finer than a unit, and to integer coordinates otherwise;
      adaptive two-level grid (~40px between major lines, each major division
      split into 5 lighter minor lines)
- [x] Undo/redo/clear: kernel snapshot history; point drags are transactional
      (one undo step); Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y
- [x] Free vs dependent points: dependent points are fixed by their
      definition (badged in the sidebar); `kernel.isDependent`
- [x] Naming conventions + renaming: auto-labels use capitals for points and
      lowercase for curves (lines, segments, circles); right-click an object
      on the canvas for a context menu (Rename today, more actions later) —
      `kernel.rename` rewrites every reference (definitions, deps, CAS
      metadata) and is undoable
- [x] More construction tools + grouped toolbar: the midpoint tool also
      accepts a single segment click (`Midpoint(s)`), a circle-through-three-
      points tool (`Circle(A, B, C)`), and related tools share one toolbar
      button that expands on hover (line/segment, circle/circle-through-3)
- [x] Save/load in a native line-based format (`A = Point(1, 2)`,
      `M = Midpoint(A, B)`, …) plus tkz-euclide (LaTeX) export — see the
      kernel and renderer READMEs
- [x] Full-bleed canvas layout with a scrollable algebra pane
- [x] Standalone desktop applications: Electron shell (`build/`) wrapping the
      production Vite build — AppImage + .deb for Linux, NSIS installer +
      portable exe for Windows (via the `Desktop builds` CI workflow); see
      [build/README.md](../build/README.md)
- [x] Length & angle measurements: `Angle(p1, vertex, p2)` (degrees) and
      `Distance(segment)` (length), plus **Length** and **Angle** canvas
      tools; measurement objects are reactive, serializable, listed in the
      algebra panel, and drawn on the canvas (value label at the segment /
      arc with the degree value at the vertex)
- [x] Points attach to lines and circles: the point tool places a dependent
      point on a clicked line or circle (`Foot(obj, x, y)` — the closest
      point on the object to the click) that follows the object; two
      crossing lines under the click become their intersection
- [x] Intersection points are independent point objects: a bare
      `Intersection(a, b)` creates one named point per intersection (e.g.
      `F`, `G`), each defined as `Intersection(a, b)[n]`; the tkz-euclide
      export maps each to `\tkzGetFirstPoint`/`\tkzGetSecondPoint`
- [x] Right-click menu: Delete (cascades to dependent objects, one undo
      step) and Hide/Show; hidden objects leave the canvas (no picking,
      snapping or marks) but keep computing — the algebra pane lists them
      dimmed with an eye toggle, and the hidden state is saved with the
      construction (`# hidden <label>` directive)
- [x] Intersections are dynamic: a missing intersection records a nonexistent
      point instead of failing; it appears and disappears as the geometry
      moves together and apart, and nonexistence propagates to dependent
      objects. Segments intersect circles, lines and each other (on their
      supporting lines, filtered to the segments), and the intersection
      tool accepts segments
- [x] Points attached to a line, segment or circle slide along their object
      when dragged, clamped to the segment; `kernel.moveAttachedPoint` /
      `kernel.canMoveAlong`; the point tool attaches to segments too
- [x] Sliders (parametric numbers): `Slider(value, min, max, step)` declares
      a user-controlled number — a draggable widget on the canvas (a movable
      box of controls) and a typed value input in the algebra pane; geometry
      depending on a slider follows it live; `kernel.setSliderValue` clamps
      and snaps to the step; serialization keeps the current value
- [x] Rotated points: `Rotate(point, center, degrees)` rotates a point around
      a center (counterclockwise positive, any finite angle), fully
      reactive — a slider behind the angle turns the point; Rotate canvas
      tool with an angle popover accepting numbers, slider references and
      expressions; LaTeX-style Greek names (`\alpha` → α) resolve in inputs
- [x] Arithmetic on numbers: `|AB|` pipe shorthand for lengths
      (`|AB|` → `Distance(A, B)`, `|s|` → `Distance(s)`) in any definition
      — `x = |AB| / |BC|` in the input bar
- [x] Formula boxes: draggable canvas text boxes anchored in world
      coordinates — LaTeX-style input (`\frac{|AB|}{|CD|}`, `\sqrt{2}`, …)
      expanded to the expression language, KaTeX rendering with the live
      value; double-click to edit, drag to move (one undo step);
      `kernel.defineText` / `setTextAnchor`, serialized with the
      construction, skipped by the tkz export
- [x] Settings menu with display precision control: gear icon (⚙️) in the
      top-right corner opens a dropdown to select 0–5 decimal places for
      all numeric displays (algebra sidebar, canvas measurements, sliders,
      formula boxes); persists in localStorage; kernel formatting functions
      accept optional `decimals` parameter (default: 2)
- [x] **Area measurements** — `Area(circle)` (π·r²) and `Area(p1, p2, ...)`
      (the polygon's area, shoelace formula, unsigned), plus an **Area**
      canvas tool in the Measure group with two modes: the first click on a
      point starts a polygon (keep clicking the next vertices; clicking the
      first point again closes it, at least three vertices), the first click
      on a circle measures that circle's area in one step. Area objects are
      reactive, serializable and listed in the algebra panel; the canvas
      fills the measured region (disc / polygon) and shows the value inside
- [x] Toolbar reorganized into logical groups: 6 main items instead of 12+
      tools — Select, Point group (point, midpoint, intersection, rotate),
      Line group (segment, line, parallel, perpendicular), Circle group
      (circle, circle-through-3), Text/Parametric group (text, slider),
      Measure group (length, angle); groups expand on hover, active tool
      shown on collapsed button
- [x] **tkz-euclide integration** — live preview pane (generated source +
      compiled render via tectonic, saved as `construction.tex`), native
      tkz-euclide constructions for the whole toolbox (parallel/
      perpendicular/bisector on lines, segments and derived lines;
      intersections via `\tkzInter**`; triangle centers via
      `\tkzDefTriangleCenter`; rotations via `\tkzDefPointBy[rotation]`;
      projections via `\tkzDefPointBy[projection]`; consolidated segment
      drawing), new tools (angle bisector, incenter, circumcenter,
      perpendicular projection with `Bisector`/`Incenter`/`Circumcenter`/
      `Projection` kernel vocabulary), and one offline toolchain (pinned
      tectonic + mini-bundle) shared by the dev middleware, the VPS
      compile service and the desktop shell; `scripts/verify-tkz.sh` gate
