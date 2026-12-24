# Tech Stack

## Core
- **Language:** TypeScript (Strict type checking for math operations)
- **Build Tool:** Vite (Fast HMR for rapid UI development)

## Math & Logic
- **Algebraic Parsing:** Custom parser + Math.js
- **Symbolic Computation (CAS):** Algebrite or SymPy (via WASM)
- **Dependency Management:** Custom DAG implementation

## Rendering
- **2D Graphics:** SVG, rendered by the headless `renderer` package
  (viewport math + object→primitive translation) inside React.
  - *Decision note (Phase 2):* the original plan listed Paper.js/Konva.js
    (Canvas-based). SVG was chosen instead: declarative rendering fits
    React, hit-testing is native (no manual math), output stays crisp at
    any zoom, and the renderer stays headless and unit-testable. Revisit
    Canvas/WebGL if scene sizes outgrow SVG (Phase 4 3D will need WebGL
    regardless).
  - "Real-time rendering loop": with SVG the render is event-driven — the
    kernel notifies subscribers and React re-renders; no rAF loop needed.
- **3D Graphics:** Three.js (WebGL)
- **Mathematical Notation:** KaTeX (for LaTeX rendering)
- **Equation Input:** Mathquill

## State & UI
- **UI Framework:** React or Vue.js
- **Communication:** Socket.io (for real-time collaboration)

## LaTeX export & compilation
- **tkz-euclide (TikZ):** the `renderer` package's exporter emits
  tkz-euclide code for the drawing — native constructions where the
  definition maps, coordinate fallbacks otherwise.
- **Compiler:** tectonic (pinned static binary) against an offline
  mini-bundle (`scripts/get-tectonic.sh`, `scripts/build-tex-bundle.sh`)
  — no TeX installation and no network at compile time. The same
  compilation core (`packages/compile`) serves the dev middleware, the
  VPS compile service and the desktop shell.
- **Preview rendering:** pdf.js (canvas) — works in the browser and in
  Electron, which ships no PDF viewer plugin.
- **Verification:** `scripts/verify-tkz.sh` compiles a fixed probe
  construction offline — the gate for exporter regressions and bundle
  drift.

## Desktop Packaging
- **Shell:** Electron — hosts the production Vite build; no native code of its own
- **Packaging:** electron-builder — AppImage + .deb (Linux), NSIS installer +
  portable exe (Windows)
- **CI:** GitHub Actions (`Desktop builds`) builds Windows natively on
  `windows-latest`; cross-building Windows from Linux would need Wine
- *Decision note:* Tauri was considered and rejected: it requires a Rust
  toolchain and cannot cross-compile Windows from Linux, while Electron
  matches the existing TypeScript/Vite toolchain. See
  [build/README.md](../build/README.md).
