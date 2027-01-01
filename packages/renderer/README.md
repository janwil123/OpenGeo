# OpenGeo — Renderer

The **presentation layer** (see [docs/architecture.md](../../docs/architecture.md)):
headless translation of kernel objects into visual primitives. No DOM, no
SVG, no React — the UI layer draws whatever this package computes, which
keeps all the interesting math unit-testable.

## Modules

### `viewport.ts` — the camera
- `Viewport` = center + uniform **scale** (pixels per world unit). One scale
  for both axes keeps circles round at any canvas aspect ratio.
- `worldToScreen` / `screenToWorld` (with the y-axis flip), `worldBounds`
- `zoomAt(vp, factor, screenPoint)` — zooms keeping the world point under
  the cursor fixed; scale clamped to `[MIN_SCALE, MAX_SCALE]`
- `panBy(vp, dragDelta)`
- `gridStep(vp, size)` / `snapToStep(value, step)` — adaptive major grid step
  and snap rounding. The UI's ▦ grid-snap mode uses `gridSnapStep`: the major
  grid step while it is finer than a unit (points snap to the visible grid
  lines), and 1 otherwise — integer coordinates remain the snap target
  whenever the major grid step is 1 or larger.
- `buildGrid` — adaptive two-level grid (nearest nice 1/2/5×10ⁿ major step
  targeting ~40px, so the spacing stays dense at every zoom level) + axis
  positions, bounded line counts at any zoom level. Every major division is
  split into `MINOR_DIVISIONS` (5) lighter minor lines, GeoGebra-style. Each
  line carries a `tier` (`major` / `minor`), which the UI renders at two
  stroke widths: major lines thicker, minor lines lighter.
- `fitToObjects` — frames all bounded geometry (points, segments, circles,
  point lists) with a margin; lines/functions are unbounded and ignored

### `scene.ts` — object → primitives
- `renderObjects(objects, viewport, size, options)` → one `RenderedObject`
  per kernel object, with `Primitive`s in screen coordinates:
  `segment`, `polyline`, `circle`, `dot`, `label`
- Point labels sit at `DEFAULT_LABEL_OFFSET` (below-right of the point, in
  screen pixels) plus the object's user `labelOffset` — the below-right
  default matches tkz-euclide's own default point-label placement, so the
  canvas and the tkz export place untouched labels alike
- Infinite lines are clipped to the visible rectangle (parametric
  Liang–Barsky style interval intersection, canonical endpoint order)
- Functions are sampled through an injected `evalFunction` callback
  (~1 sample / 2px): non-finite values and asymptote-sized jumps split the
  curve into separate branches (so `1/x` renders as two branches), and
  extreme values are clamped so screen coordinates stay sane

### `angleMark.ts` — angle marks
- `angleMarkOf(object, byLabel)` — geometry of an `Angle(...)` measurement's
  mark, and the mark sizes, shared by `scene.ts` and `tkz.ts` so that both
  draw the same thing. By default, right angles get a square or an arc with
  a dot (`rightAngleStyle` option of both), without a value, and other angles
  an arc with the value. The object's `angleStyle` can change this to any of the
  arcs or ticks, the radius and the label there are.

### `labelText.ts` — labels in the user's own words
- `labelRuns(typed)` — splits `β_1`, `pi/2`, `90^\circ`, … into text,
  subscripts, superscripts and (`\frac{π}{3}`) fractions for the canvas.
- `labelTextToLatex(typed)` — the same as LaTeX math that compiles whatever
  was typed.

### `lineStyle.ts` — line styles
- Maps the kernel's named line types, widths and colors to their SVG and TikZ/xcolor
  forms; `scene.ts` passes an object's `lineStyle` on, `tkz.ts` emits it as
  options (`\tkzDrawLine[dashed,color=red](A,B)`).

### `tkz.ts` — tkz-euclide (LaTeX) export
- `toTkzEuclid(objects, options?)` — translates kernel objects into
  tkz-euclide code. Where the definition maps cleanly, the *construction*
  is reproduced with native tkz commands (`\tkzDefMidPoint`, `\tkzInterLL`,
  `\tkzInterLC`, `\tkzInterCC`, `\tkzDefLine[parallel=through …]`,
  `\tkzDrawCircle`, `\tkzDefShiftPoint`, …); anything else (bare expressions,
  indexed references like `I[1]`, unresolvable chains) falls back to helper
  points computed from the object's current value, so the picture is always
  geometrically correct. Functions and numbers cannot be represented in
  tkz-euclide and are skipped with a comment, except angle measurements,
  which are drawn as marks (`\tkzDrawArc`, `\tkzMarkRightAngle`).
- Sliders that the drawing uses become macros (`\def\sliderk{2}`);
  `numberExpression.ts` turns the expressions they are in into `\fpeval`. A
  point with no native form keeps its current coordinates and does not follow
  them.
- Hidden objects are defined (others may be built on them) but not drawn.
- Point labels follow the canvas placement: untouched labels stay in one
  bulk `\tkzLabelPoints` (tkz's default below-right); a label the user
  dragged on the canvas is exported as a TikZ node at the drag's offset
  from the point — `\node[label style] at ($(P)+(Xpt,Ypt)$) {$P$};`. The
  offset is the drag (not the total on-canvas position), converted
  world-faithfully at the viewport scale (`viewportScale` option), so
  the label moves linearly with the drag; the anchor stays `label
  style`'s default (below right), so there is no snapping between
  directions. The pt values can be fine-tuned by editing the generated
  source.
- Options: `{ document: true }` (default) wraps the picture in a standalone
  LaTeX document; `{ comments: true }` (default) emits `%` annotations;
  `{ viewportScale }` sets the canvas scale (px per world unit) used to
  convert dragged-label offsets into world-faithful pt offsets (default
  50, the app's default zoom).
- UI: the 📐 tkz-euclide button in the header downloads `construction.tex`.
- Syntax verified against the tkz-euclide v4/v5 manual and source; generated
  documents compile with pdflatex and render the intended figures.

### `latex.ts` — expression → LaTeX
- `expressionToLatex(expression)` — renders a kernel expression as a LaTeX
  string for the UI's KaTeX formula boxes: pipe notation comes back as
  itself (`Distance(A, B)` → `|AB|`), division becomes `\frac{}{}`, and
  `sqrt`, `Angle` and the trig functions get their LaTeX forms. Unmapped
  constructs fall back to the node's source text, so rendering never fails
  on an expression the kernel accepted.

## Development

```bash
npm run build      # compile to dist/
npm test           # vitest unit tests (156: viewport, scene, tkz export, latex)
npm run typecheck  # strict type-check, including tests
```

Tests run against the kernel **source** (aliased in `vitest.config.ts`),
so no kernel rebuild is needed between kernel and renderer test runs.