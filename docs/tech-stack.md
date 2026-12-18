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
