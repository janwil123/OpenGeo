# OpenGeo — Kernel

The headless mathematical engine for the project: object model, dependency
graph (DAG), algebraic parser, and reactive updates. It has **no DOM or
Canvas knowledge** — see [docs/architecture.md](../../docs/architecture.md).

## Concepts

- **`GeoObject`** — a node in the dependency graph: `label`, `kind`,
  `definition`, `deps`, and its computed `value` (a plain, serializable
  geometry object: `Point2`, `Line2`, `Segment2`, `Circle2`, a number, or a
  `FunctionValue`).
- **`DependencyGraph`** — cycle-free edges (`from → to` = "from depends on
  to"). Cycles are rejected at insertion; `topologicalSort()` /
  `downstreamOf()` give the recomputation order.
- **Reactive updates** — `movePoint()` and `update()` recompute every
  downstream object in topological order, so constructions stay consistent.
- **Free vs dependent points** — only *free* points (no dependencies,
  e.g. `A = Point(1, 2)`) can be moved with `movePoint`; dependent points
  (e.g. `M = Midpoint(A, B)`) are fixed by their definition and throw if
  moved (`kernel.isDependent(obj)` checks this). Redefine them with
  `update()` to turn them into free points.
- **Lazy functions** — `f(x) = x^2 + A.x` is stored as an expression and
  evaluated on demand against the *current* values of its dependencies, so
  it is always up to date without recomputation. Functions can compose
  (`g(x) = f(x) + 1`).
- **Numerical stability** — all internal equality checks are
  epsilon-based (`numeric.ts`), per the architecture doc.

## Input language

| Form | Example | Result |
| --- | --- | --- |
| Assignment | `A = Point(1, 2)` | point object |
| Tuple shorthand | `A = (1, 2)` | point object |
| Function | `f(x) = x^2 + A.x` | function object (lazy) |
| Bare expression | `Point(3, 4)` | object with an auto label — capitals for points (`A`, `B`, …), lowercase for curves (`a`, `b`, …), Greek letters for angles (`α`, `β`, …) |
| Number | `r = 2.5` | number object |

Labels start with a letter (Latin or Greek — `α`, `θ`, … are valid) or an
underscore, then letters, digits or underscores. The geometry function names
below are reserved and cannot be used as labels; auto-labels skip the
letters most easily confused with built-ins and conventions — `I`, `O` for
points, `i`, `o` for curves.

**Geometry vocabulary** (on top of everything mathjs provides):
`Point`, `Line`, `Segment`, `Circle`, `Midpoint`, `Distance`, `Slope`,
`Angle`, `Area`, `Foot`, `Parallel`, `Perpendicular`, `Intersection`,
`Slider`, `Rotate`, `Homothety`.

- `Point(x, y)` — a point with finite coordinates
- `Line(p1, p2)` — line through two points (standard form `a·x + b·y = c`);
  the two points must be distinct
- `Segment(p1, p2)` — the segment between two points (a zero-length
  segment is allowed, but has no direction: it contributes nothing to
  `Parallel`/`Perpendicular`/`Intersection`)
- `Circle(center, radius | pointOnCircle)` — or `Circle(p1, p2, p3)` for the
  circle through three points (circumcircle; collinear points are rejected)
- `Midpoint(p1, p2)` — or `Midpoint(segment)` for a segment's midpoint, so
  it follows the segment's endpoints
- `Distance(p1, p2)` — point↔point; `Distance(point, line)` — perpendicular
  distance; `Distance(segment)` — the segment's length
- `|AB|` — **pipe shorthand** for a length: two point labels expand to
  `Distance(A, B)`, a single label to `Distance(s)` (e.g. a segment's
  length). Usable anywhere an expression is accepted — `x = |AB| / |BC|`,
  `f(t) = |AB| * t`, … — dependencies and reactivity work as usual, and
  definitions keep the notation you typed (so it survives editing and
  save/load)
- `Slope(p1, p2)` — the slope of the line through two points, as a number;
  `Infinity` for a vertical line
- `Angle(p1, vertex, p2)` — the angle ∠(p1, vertex, p2) at `vertex`, in
  degrees, in [0, 180]
- `Area(circle)` — the area of a circle, π·r²; `Area(p1, p2, ..., pn)` —
  the area of the polygon with the given vertices in order (at least
  three), via the shoelace formula; the result is unsigned, so the vertex
  order does not matter
- `Intersection` — line∩line → point; line∩circle / circle∩circle /
  segment∩circle → a point list; segment∩line / segment∩segment → point.
  A bare `Intersection(a, b)` definition with a point-list result creates **one
  point object per candidate point** (two for pairs involving a circle),
  named independently (the first takes the explicit or auto label, the rest
  get auto labels); each is defined as `Intersection(a, b)[n]`, so the
  points can be referenced, moved and deleted on their own. The indexed form
  `Intersection(a, b)[1]` is an ordinary definition selecting a single
  point. The points have an order that does not change while the
  objects move: along the line from its first point to its second (likewise
  for a segment), and for circle∩circle first the point to the right, then
  the one to the left of the line from the first center to the second. The
  tkz-euclide export maps each point to
  `\tkzGetFirstPoint`/`\tkzGetSecondPoint`, which follow another rule. A segment acts as a line: the
  meeting is computed on its supporting line, but only the points that lie
  *on the segment* are returned — for two segments, on *both* (see
  *Nonexistent intersection points* below).
- `Foot(line | segment | circle, x, y)` — the point on the object closest
  to `(x, y)`: for a line, the foot of the perpendicular (the projection);
  for a segment, the projection clamped to the endpoints (the point never
  leaves the segment); for a circle, the radial projection from the center.
  It depends on the object and the (fixed) coordinates only, so it stays on
  the object when that object moves — the canvas point tool uses it to
  attach a point to a clicked line, segment or circle (two crossing lines
  under the click become their intersection). Attached points can be slid
  along their object with `kernel.moveAttachedPoint` (see below).
- `Parallel` / `Perpendicular` — (line or segment, point) in either order;
  a segment contributes the direction of its supporting line
- `Slider(value, min, max, step)` — declares a **slider**: a number object
  with a user-controlled value between `min` and `max`, in increments of
  `step` (all four arguments are plain numeric literals — a slider is free,
  so it must not reference other objects). See *Sliders (parametric
  numbers)* below.
- `Rotate(point, center, degrees)` — rotates a point around a center by an
  angle in **degrees**, counterclockwise positive (the mathematical
  convention; on the canvas, where the y-axis points up, positive angles
  turn counterclockwise on screen). Any finite angle works — it is not
  restricted to a range (370° is 10°). The result is fully reactive: moving
  the point or the center — or a slider behind the angle (`Rotate(A, O, α)`
  with a slider `α`) — moves the rotated point. This is the building block
  for parametric angular constructions: attach a point to a line, rotate
  it by the slider's angle around a point on the line, and join — the
  rotated line follows the slider.
- `Homothety(point, center, ratio)` — the image of a point under a homothety:
  `ratio` times as far from the center, on the other side when negative.
  Reactive in all three, like `Rotate`; the ratio can be any number or
  expression (`k`, `-1/2`, `|AB| / |CD|`).
- A bare `Distance(...)`, `Angle(...)` or `Area(...)` definition creates a
  *measurement* object, reactive to the measured geometry. Segment lengths
  are marked as `|AB| = …`, referencing the segment's endpoints (the UI
  shows them on the segment's own algebra row rather than as a separate
  row); angles are auto-labelled with Greek letters (α, β, …) and drawn as
  an arc with the degree value at the vertex, or the right-angle mark at
  90°; areas are drawn as the
  measured region filled — a disc for a circle, a polygon for
  `Area(p1, p2, ...)` — with the value inside. Measurement values are
  shown with two decimals.
- References to other objects work anywhere, including dot access (`A.x`)

### CAS commands (algebrite)

Symbolic commands operating on expressions or function objects:

| Input | Result |
| --- | --- |
| `g(x) = Derivative(f)` | f′ — re-derived when f changes |
| `h(x) = Integral(f)` | antiderivative (no constant of integration) |
| `s(x) = Simplify((x^2 + x)/x)` | simplified expression |
| `e(x) = Expand((x + 1)^3)` | expanded polynomial |
| `fa(x) = Factor(x^2 - 1)` | factored form |

The argument is either a function label or a literal expression. Object
references inside (`A.x`, number objects like `r`) are replaced with
placeholder symbols that resolve to **current** values at evaluation time —
so `g(x) = Derivative(A.x * x^2)` stays correct when A moves, with no
re-derivation. CAS-of-CAS chains (`h = Derivative(g)`, `g = Derivative(f)`)
re-derive transitively. Commands must form the whole definition
(`g(x) = Derivative(f) + 1` is rejected) and cannot be nested.

## API

```ts
import { Kernel } from 'kernel';

const kernel = new Kernel();

kernel.define('A = Point(0, 0)');
kernel.define('B = Point(4, 0)');
kernel.define('L = Line(A, B)');
kernel.define('f(x) = x^2');

kernel.movePoint('A', 1, 1);        // free points only; L (and anything else) recomputes
kernel.canMoveAlong(kernel.getObject('P')); // true for an attached `Foot(...)` point
kernel.moveAttachedPoint('P', 3, 7); // slides an attached point along its object
kernel.setSliderValue('r', 90);     // sets a slider's value (clamped, snapped); dependents recompute
kernel.defineText('|AB| / |CD|', { x: 1, y: 2 }); // canvas formula box (number + world anchor)
kernel.setTextAnchor('D', { x: 3, y: 4 });        // moves a formula box
kernel.isDependent(kernel.getObject('M')); // true for `M = Midpoint(A, B)`
kernel.update('B', 'B = Point(2, 6)');
kernel.evalFunction('f', 3);        // 9
kernel.evaluate('Distance(A, B)');  // one-off evaluation
kernel.evaluate('|AB| / |BC|');     // one-off, with pipe shorthand

kernel.removeObject('A');           // cascades to L and everything downstream
kernel.setHidden('B', true);        // hides B on the canvas (undoable)
kernel.rename('A', 'P');            // rewrites every reference (definitions, deps, CAS)
kernel.subscribe(() => render());   // notified on every mutation
```

### Renaming

`kernel.rename(idOrLabel, newLabel)` gives an object a new name and rewrites
*every* reference to it — dependent definitions (`M = Midpoint(A, B)` →
`M = Midpoint(P, B)`), dependency lists, function expressions and CAS
metadata (command targets and placeholder refs) — so the construction keeps
working under the new name, and the rename is a single undo step. Renaming
onto an existing (or invalid/reserved) label is rejected. In the UI: right-
click an object on the canvas → **Rename**.

### Hiding and deleting

`kernel.setHidden(idOrLabel, hidden)` toggles an object's canvas visibility:
a hidden object is not drawn and cannot be picked on the canvas (no
dragging, snapping or right-click target), but keeps its value and its
dependents keep updating. The state is undoable (setting the state the
object already has records no step) and persisted with the construction (a
`# hidden <label>` directive line). In the UI: right-click an object on the
canvas → **Hide**, or the eye button on its algebra-pane row — hidden
objects stay listed there, dimmed, with the same eye to show them again. A
measurement mark disappears together with the geometry it measures.

`kernel.removeObject(idOrLabel)` deletes an object *and everything that
depends on it* — the whole cascade is one undo step. In the UI: right-click
→ **Delete**, or the ✕ on the algebra-pane row.

### Nonexistent intersection points

Intersections are *dynamic*: the geometry they are defined on can move
through configurations where the objects do not meet, and the construction
must survive that. Following GeoGebra, an intersection that does not exist
is **recorded as a nonexistent point** (`value: null`) rather than rejected:

- **Defining** `Intersection(a, b)` on objects that do not meet (a line
  outside a circle, parallel lines, a segment missing its circle, two
  segments that do not cross) creates its candidate points anyway —
  nothing is drawn for them, and they appear as soon as the geometry
  intersects again.
- **Moving** the geometry out of intersection makes the points disappear
  from the canvas (`value: null`); moving it back brings them to life at
  their new positions. Recomputation never throws over a missing
  intersection, so dragging a point is never blocked.
- **Both candidates of a circle pair always exist** as objects: a tangent
  configuration has one real point and one nonexistent candidate, so the
  second point is there when the line becomes a secant.
- **Nonexistence propagates**: an object that depends on a nonexistent
  point (a midpoint of it, a line through it, …) is itself nonexistent —
  without evaluating or erroring — and recomputes to life when the point
  does. Defining a new object on a nonexistent point is allowed too: its
  kind follows from the definition's head (`Midpoint(…)` → point,
  `Line(…)` → line, …; other expressions are numbers) and it starts
  nonexistent.
- **Degenerate geometry is nonexistent too**: when dragging a point makes a
  circle's three points collinear or a line's two points coincide, that
  object and its dependents disappear until the geometry recovers. *Typing*
  such a definition is still an error.
- **A segment keeps the numbering**: with one of the two points off the
  segment, that point is nonexistent and the other keeps its index.
- **Functions are lazy** and stay definable over nonexistent points; the
  renderer plots nothing for a function whose dependency is missing.
- Nonexistent points are not drawn, not pickable, not draggable and not
  snap targets; the algebra pane lists them dimmed with a *does not exist*
  note. They serialize as their indexed definition (`F =
  Intersection(L, c)[1]`) and replay as nonexistent until the geometry
  intersects.

### Moving points along their object

A point attached to a line, segment or circle (`Foot(object, x, y)` with
numeric anchors — the shape the canvas point tool creates) can be **slid
along its object**: `kernel.moveAttachedPoint(idOrLabel, x, y)` moves the
anchor to `(x, y)` and recomputes the point as the point of the object
closest to them — on a segment the projection is clamped to the endpoints,
so the point never leaves it; on a circle it travels around the circle.
The stored definition is rewritten with the new anchor (the position
survives save/load), everything downstream recomputes, and the UI wraps a
drag in a transaction, so a whole slide undoes as one step.

`kernel.canMoveAlong(object)` tells whether a point is attached and can be
slid. Points with object-reference anchors (`Foot(L, r, 3)` with number
objects `r`) keep their definition-driven semantics and are edited through
`update` instead; other dependent points remain fixed by their definition.

### Sliders (parametric numbers)

A slider is a **number object with a user-controlled value** — the entry
point for parametric constructions: geometry that depends on the slider
follows it live, so the picture changes as the value is dragged.

```text
r = Slider(45, 0, 180, 1)     // value 45, limits 0…180, step 1
c = Circle(O, r)              // depends on the slider — follows it
```

- **Declaration**: `Slider(value, min, max, step)` — all four arguments are
  plain numeric literals (a slider must stay free: no dependencies, so
  recomputation never overwrites its value). The start value is clamped
  into the limits; `min < max` and `step > 0` are required.
- **Setting the value**: `kernel.setSliderValue(idOrLabel, v)` clamps `v`
  to the limits and snaps it to the step grid (counted from `min`), then
  recomputes everything downstream — one undo step; the UI wraps a drag in
  a transaction, so a whole drag undoes at once. The UI offers the value as
  a draggable slider widget on the canvas and as a typed input in the
  algebra pane (typed values are clamped and snapped like any other).
- **Free, like a free point**: a slider has no dependencies; its value is
  user-controlled state, not a computed one. Rename, hide, delete, undo and
  save/load work like for any other object — serialization writes the
  *current* value (`r = Slider(47.5, 0, 180, 0.5)`), so a dragged slider
  survives save/load.
- A hidden slider keeps its value, and its dependents keep updating.

### Formula boxes (canvas text)

`kernel.defineText(expression, anchor)` creates a **formula box**: a number
object — any numeric expression (`|AB| / |CD|`, `sqrt(2)`, a slider
reference, …) — anchored at world coordinates. The UI draws the expression
(rendered with KaTeX) and its **live value** at the anchor; the box
recomputes like any other object (move a point, the number follows).

- `kernel.setTextAnchor(idOrLabel, anchor)` moves the box — undoable; the
  UI wraps a drag in a transaction, so a whole drag undoes as one step.
- The expression must evaluate to a **number** — a point, a line, … is
  rejected before anything is created. LaTeX-style sugar (`\frac{…}{…}`,
  `\sqrt{…}`, Greek names) is expanded by the UI before the kernel sees
  it; the kernel takes plain expressions.
- Boxes are number objects: rename, hide, delete, undo and the algebra
  pane work like for any other number; serialization stores the anchor as
  a `# textAnchor <label> <x> <y>` directive, so a dragged box survives
  save/load. The tkz-euclide export skips them (like all numbers).

### History (undo/redo)

- `kernel.undo()` / `kernel.redo()` with `canUndo()` / `canRedo()` — every
  mutation (define, update, movePoint, rename, removeObject, clear) is one
  undo step; the full kernel state (objects, labels, graph edges, id
  counters) is snapshotted, so downstream recomputations, rewrites and
  cascade deletes roll back consistently. History is capped at 100 steps.
- `beginTransaction()` / `endTransaction()` group mutations into a single
  undo step — the UI wraps point drags in one, so a whole drag undoes at
  once (a drag without movement adds no step).
- `kernel.clear()` removes everything (undoable, with a confirm in the UI).
- UI shortcuts: **Ctrl/Cmd+Z** undo, **Ctrl/Cmd+Shift+Z** / **Ctrl+Y** redo.

Errors are thrown with descriptive messages (unknown objects, invalid
geometry arguments, dependency cycles, duplicate labels, …).

## Saving and loading

- `serializeConstruction(kernel)` — the native `.geo` format: one definition
  per line (`A = Point(1, 2)`, `M = Midpoint(A, B)`, `g(x) = Derivative(f)`,
  …) in creation order, behind a `#` comment header. Free points are written
  from their *current* coordinates (a drag updates the value, not the stored
  definition) with an explicit label, so auto-labeled points survive; every
  other object keeps its definition — the file is a human-readable
  construction script that replays exactly.
- `loadConstruction(kernel, text)` — replaces the kernel's contents with the
  file. The whole file is validated on a scratch kernel first (a malformed
  line can never leave the target half-loaded), and clear + define runs as a
  single undo step.
- `parseConstruction(text)` — the line splitter (skips blank lines and `#`
  comments, handles CRLF) if you only need the definitions.
- Labels the user has dragged away from their default position (see the
  select tool's label dragging) are stored as `# labelOffset <label> <dx>
  <dy>` directive lines — screen-pixel offsets applied after the definition;
  `parseLabelOffsets(text)` picks them up, and any other `#` line stays a
  free comment, so hand-written and older files load unchanged.
- Formula boxes (see *Formula boxes*) are stored with a `# textAnchor
  <label> <x> <y>` directive line — the world coordinates of the box's
  anchor; `parseTextAnchors(text)` picks them up, and files without them
  load unchanged.
- Hidden objects (see *Hiding and deleting*) are stored as `# hidden
  <label>` directive lines; `parseHidden(text)` picks them up, and files
  without them load unchanged.
- Line styles, set with `kernel.setLineStyle(idOrLabel, { dash, width,
  color })` on lines, segments, circles and functions (names in
  `LINE_DASHES`, `LINE_WIDTHS` and `LINE_COLORS`), are stored as
  `# style <label> <dash> <width> <color>` directive lines; `parseLineStyles(text)` picks them up.
- Angle labels and marks, set with `kernel.setAngleStyle(idOrLabel, { label,
  text, mark, radius })` on `Angle(...)` measurements — `label` is one of
  `ANGLE_LABELS` (`text` shows the given `text`), `mark` one of `ANGLE_MARKS`, `radius` in canvas pixels within
  `ANGLE_RADIUS` — work the same way, as
  `# angleStyle <label> <label-kind> <mark> <radius>` and
  `# angleText <label> <text>` lines.
- UI: the 💾 Save / 📂 Open buttons in the header use these (downloads as
  `construction.geo`).

## Development

```bash
npm run build      # compile to dist/
npm test           # vitest unit tests (354: math accuracy, DAG, reactivity, CAS, rename, history, save/load, sliders, rotation, pipe notation, formula boxes)
npm run typecheck  # strict type-check, including tests
```