# Architecture Design

## Core Philosophy: The Unified Dependency Graph
The software is built around a single source of truth: a **Directed Acyclic Graph (DAG)**. Every mathematical object is a node in this graph.

### 1. The Kernel (Headless Engine)
The Kernel manages the state of the mathematical world.
- **Nodes:** Represent objects (e.g., `Point`, `Line`, `Circle`).
- **Edges:** Represent dependencies (e.g., `Line A` depends on `Point B` and `Point C`).
- **Reactive Updates:** When a node's properties change (e.g., a point is moved), the Kernel performs a topological sort to identify and recalculate all downstream dependencies.

### 2. The Layers
- **Logic Layer (Kernel):** Pure math, no DOM or Canvas knowledge.
- **Presentation Layer (Renderer):** Translates Kernel objects into visual primitives (SVG/Canvas/WebGL).
- **Interaction Layer (Input):** Translates user events (mouse/touch) into Kernel commands (e.g., `movePoint(id, x, y)`).

### 3. Numerical Stability
To handle floating-point precision issues, all equality checks must use an epsilon-based approach:
`|a - b| < epsilon`

### 4. The tkz-euclide export & compile pipeline
- **Export:** the renderer's `tkz` exporter translates kernel objects into
  tkz-euclide (LaTeX/TikZ) code — native constructions wherever the
  definition maps cleanly (parallel/perpendicular/bisector on lines,
  segments and derived lines; intersections via `\tkzInter**`; triangle
  centers; rotations; projections), computed-coordinate fallbacks
  otherwise. The output is organised in three sections: free-point
  declarations, dependent declarations (topological order), drawing
  commands.
- **Compile:** the `compile` package runs the pinned tectonic binary
  against an offline mini-bundle (`tectonic --bundle <bundle> input.tex`
  → `pdf`) — no TeX installation, no network. One implementation, three
  transports: the Vite dev middleware (`POST /api/compile`), the VPS
  compile service behind Caddy, and the Electron main process (IPC).
- **Verify:** `scripts/verify-tkz.sh` is the gate — a fixed probe
  construction exercising every exporter path is compiled offline; any
  invalid syntax, missing package or exporter regression fails it (and
  catches tkz-euclide bundle drift when run on a schedule).
