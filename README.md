# OpenGeo

A modern, web-native dynamic geometry tool — in the spirit of GeoGebra — that
bridges geometry, algebra, and calculus through a unified, dependency-driven
engine. Define points, lines, circles, and functions in an algebraic input
language; drag them around and watch every dependent construction follow.

## Features

- **Unified dependency graph (DAG)** — every object is a node; moving a point
  recomputes everything downstream, in topological order.
- **Algebraic input language** — `A = Point(1, 2)`, `f(x) = x^2 + A.x`,
  `M = Midpoint(A, B)`, plus a geometry vocabulary (`Line`, `Segment`,
  `Circle`, `Intersection`, `Parallel`, `Perpendicular`, `Bisector`,
  `Incenter`, `Circumcenter`, `Projection`, `Distance`, `Rotate`,
  `Slider`, …); `|AB|` is pipe shorthand for a length, so
  `x = |AB| / |BC|` just works. Type any definition in the input bar.
- **CAS via algebrite** — `g(x) = Derivative(f)`, `Integral`, `Simplify`,
  `Expand`, `Factor`, kept reactive through placeholder substitution.
- **Interactive 2D canvas** — zoom/pan, adaptive grid with grid-snap mode,
  construction tools with snapping and rubber-band previews, formula boxes
  with live values, undo/redo.
- **Measurements** — length, angle and area tools draw reactive marks on the
  canvas (a `|AB| = …` label at the segment's endpoints, an arc with the
  degree value at the vertex; an area tool measures a circle in one click,
  or a polygon by clicking its vertices and closing on the first one — the
  region is filled and the value shown inside); lengths live on the
  segment's algebra row, angles get Greek auto-labels (α, β, …).
- **Parametric constructions** — `Slider(v, min, max, step)` declares a
  user-controlled number with a draggable widget on the canvas; `Rotate(point,
  center, degrees)` rotates a point around a center — drive the angle with a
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
| `npm test` | Unit tests (kernel + renderer, 473 tests) |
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