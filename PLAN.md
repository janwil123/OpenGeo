# Project Plan: OpenGeo

This document serves as the entry point for the project. Detailed technical specifications can be found in the [docs/](./docs/) directory.

## Quick Links
- [Roadmap](./docs/roadmap.md)
- [Architecture](./docs/architecture.md)
- [Tech Stack](./docs/tech-stack.md)

## Vision
To create a modern, web-native, and highly extensible mathematical exploration tool that bridges the gap between geometry, algebra, and calculus through a unified dependency-driven engine.

## Current Status
- [x] Project Initialization
- [x] Phase 1: The Mathematical Kernel (object model, DAG, parser, 132 unit tests)
- [x] Phase 2: The 2D Visualizer (zoom/pan/grid, drag & click interaction, real-time SVG rendering)
- [x] Phase 3: Algebra & Graphing (inline editing, function plotting, CAS via algebrite)
- [x] Beyond the roadmap: construction tools, grid-snap mode (grid lines
      when finer than a unit, integers otherwise) with an adaptive two-level
      grid, undo/redo/clear history, free-vs-dependent point semantics,
      capital-letter point vs lowercase-curve auto-naming, right-click
      context menu with renaming (`kernel.rename` rewrites all references),
      save/load in a native line-based format + tkz-euclide (LaTeX) export,
      sliders and rotated points (`Slider`, `Rotate`) for parametric
      constructions, formula boxes on the canvas (LaTeX-style input,
      KaTeX rendering, live values), **settings menu with display precision
      control** (0–5 decimal places, persists in localStorage), **toolbar
      reorganized into logical groups** (6 main items instead of 12+ tools),
      **segment∩segment intersections** (dynamic, like every other
      intersection) and right-click menus for the canvas overlays
      (formula boxes, sliders)
      (401 tests total: kernel + renderer)
- [x] Desktop packaging: Electron shell in `build/` — AppImage + .deb for
      Linux, NSIS installer + portable exe for Windows (built natively in CI);
      `npm run desktop` for a hot-reloading dev mode, `npm run dist:linux` /
      `npm run dist:win` for artifacts (see [build/README.md](./build/README.md))
- [x] tkz-euclide integration: live preview pane (generated source +
      compiled render via tectonic), native tkz-euclide constructions for
      the whole toolbox, new tools (angle bisector, incenter, circumcenter,
      perpendicular projection), and one offline toolchain (pinned tectonic
      + mini-bundle, `scripts/verify-tkz.sh` gate) shared by the dev
      middleware, the VPS compile service and the desktop shell
      (435 tests total: kernel + renderer)

The UI provides a full-bleed interactive canvas with construction tools plus a
scrollable algebra sidebar with inline editing. See
[packages/kernel/README.md](./packages/kernel/README.md) and
[packages/renderer/README.md](./packages/renderer/README.md) for the APIs.
