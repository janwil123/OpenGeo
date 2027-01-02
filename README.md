# OpenGeo

**Draw a geometric figure, get clean LaTeX.** OpenGeo is a free dynamic
geometry app in the spirit of GeoGebra. Drag a point and the whole
construction follows, while a live pane shows the same figure typeset with
[tkz-euclide](https://ctan.org/pkg/tkz-euclide), ready for your paper,
worksheet or exam.

![OpenGeo: a triangle in a semicircle, on the canvas and typeset in the tkz-euclide pane](./docs/images/screenshot.png)

**[Try it in your browser](https://opengeo.varamu.eu)**, no installation or
account needed. You can also
[download it for Linux or Windows](https://github.com/janwil123/OpenGeo/releases/latest)
(AppImage, .deb, installer or portable .exe) or [run it from source](#quick-start).

Wherever it can, the export keeps your construction instead of computed
coordinates, so the code stays readable and easy to edit. This is a right
triangle in a semicircle (Thales's theorem):

```latex
\tkzDefPoint(-4, 0){A}
\tkzDefPoint(4, 0){B}
\tkzDefMidPoint(A,B) \tkzGetPoint{O}
\tkzDefPointBy[rotation= center O angle 110](B) \tkzGetPoint{C}
\tkzDrawCircle(O,A)
\tkzMarkRightAngle[size=0.28](A,C,B)
\tkzDrawSegments(A,B A,C B,C)
\tkzDrawPoints(A,B,O,C)
\tkzLabelPoints(A,B,O,C)
```

Besides drawing with the tools, you can type definitions such as
`M = Midpoint(A, B)` or `f(x) = x^2`. Geometry, algebra and calculus share one
engine, so everything updates together.

## Features

- **Gallery** — 30 drawings to explore and build on: classic theorems from
  Thales to Morley and Poncelet, compass-and-straightedge constructions, and
  pictures that move with a slider. They are ordinary
  [`.geo` files](./packages/ui/src/gallery/sketches/).
- **Unified dependency graph (DAG)** — every object is a node; moving a point
  recomputes everything downstream, in topological order.
- **Algebraic input language** — `A = Point(1, 2)`, `f(x) = x^2 + A.x`,
  `M = Midpoint(A, B)`, plus a geometry vocabulary (`Line`, `Segment`,
  `Circle`, `Intersection`, `Parallel`, `Perpendicular`, `Bisector`,
  `Incenter`, `Circumcenter`, `Projection`, `Distance`, `Rotate`,
  `Homothety`, `Slider`, …); `|AB|` is pipe shorthand for a length, so
  `x = |AB| / |BC|` just works. Type any definition in the input bar.
- **CAS via algebrite** — `g(x) = Derivative(f)`, `Integral`, `Simplify`,
  `Expand`, `Factor`, kept reactive through placeholder substitution.
- **Interactive 2D canvas** — zoom/pan, adaptive grid with grid-snap mode,
  construction tools with snapping and rubber-band previews, formula boxes
  with live values, undo/redo.
- **Line styles** — solid, dashed, dotted or dash-dotted, in four widths and
  eight colors, from the right-click menu or the algebra pane; the LaTeX export
  uses them too.
- **Measurements** — length, angle and area tools draw reactive marks on the
  canvas (a `|AB| = …` label at the segment's endpoints, an arc with the
  degree value at the vertex; an area tool measures a circle in one click,
  or a polygon by clicking its vertices and closing on the first one — the
  region is filled and the value shown inside); lengths live on the
  segment's algebra row, angles get Greek auto-labels (α, β, …) and can show
  their name, a label of your own (`2α`, `π/2`) or none instead of the value, with one to three arcs or
  ticks to mark equal angles, and a slider for the size of the arc.
- **Parametric constructions** — `Slider(v, min, max, step)` declares a
  user-controlled number with a draggable widget on the canvas; `Rotate(point,
  center, degrees)` rotates a point around a center and `Homothety(point, center,
  ratio)` scales it from one — drive the number with a
  slider and the whole construction follows it live.
- **Naming & renaming** — auto-labels use capitals for points, lowercase
  for curves and Greek letters for angles; right-click any object —
  formula boxes and sliders included — for a context menu (Rename,
  Hide/Show, Delete).
- **Save/load & export** — native line-based `.geo` format, plus a live
  **tkz-euclide pane**: the generated TikZ source updates as you draw,
  compiles to a rendered preview (pinned tectonic + pdf.js), and saves
  with one click as `construction.tex`.
- **Desktop apps** — Electron shell: AppImage/.deb (Linux), NSIS + portable
  exe (Windows), built in CI.

## Quick start

Requires Node.js ≥ 20 (npm workspaces).

```bash
npm install
npm run dev          # Vite dev server → http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Web app with hot reload |
| `npm test` | Unit tests (kernel, renderer and gallery, 603 tests) |
| `node scripts/verify-sandbox.mjs` | Check that the VPS compile sandbox holds (Linux, bubblewrap) |
| `./scripts/verify-tkz.sh` | Compile the tkz-euclide probe offline — the exporter gate |
| `npm run typecheck` | Strict type-check across all packages |
| `npm run build` | Production build of all packages |
| `npm run desktop` | Electron dev mode (hot-reloading) |
| `npm run dist:linux` / `dist:win` | Desktop installers (native CI builds) |
| `./deploy/deploy.sh` | Build + deploy the web app to a VPS (Caddy) — see [deploy/](./deploy/) |
| `./deploy/deploy-compile.sh` | Deploy the VPS compile service (tkz preview) |

## Project layout

```
packages/
  kernel/     headless math engine: object model, DAG, parser, CAS,
              serialization, undo/redo        → packages/kernel/README.md
  renderer/   headless viewport math + object→SVG translation,
              tkz-euclide export              → packages/renderer/README.md
  ui/         React + Vite app: canvas, tools, algebra sidebar,
              tkz-euclide preview pane
  compile/    tkz-euclide compilation core (tectonic wrapper) shared by
              the dev middleware, the VPS service and the desktop shell
build/        Electron shell + electron-builder config
deploy/       VPS deployment (build + rsync scripts, compile service,
              Caddy site config)
third_party/  tkz-euclide, for the TeX bundle
scripts/      toolchain + verification: get-tectonic, build-tex-bundle,
              tex-probe, verify-tkz
docs/         architecture, roadmap, tech stack
```

Release history: see [CHANGELOG.md](./CHANGELOG.md).

The architecture is strictly layered: the **kernel** holds all state and
logic (no DOM), the **renderer** translates kernel objects into visual
primitives, and the **UI** maps user events onto kernel commands. See
[docs/architecture.md](./docs/architecture.md).

## Credits

OpenGeo is developed by Jan Willemson with the help of AI models: the
original version was written with Qwen4, and later work with Claude.

## License

GPL-3.0-or-later — see [LICENSE](./LICENSE).