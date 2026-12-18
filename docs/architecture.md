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
