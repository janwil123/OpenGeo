# OpenGeo — Desktop builds

Packaging jobs for the standalone OpenGeo desktop applications (Linux and
Windows). The Electron shell lives in this directory; it simply hosts the
production Vite build of `packages/ui` — all application logic stays in
`packages/kernel`, `packages/renderer`, and `packages/ui`.

## Layout

```
build/
  package.json           # "desktop" workspace: scripts + dev dependencies
  tsconfig.json          # compiles src/*.ts -> dist/*.js
  electron-builder.yml   # packaging configuration (targets, metadata)
  src/main.ts            # Electron main process (window, lifecycle, security, compile IPC)
  src/preload.cts        # the renderer's tkz-euclide compile bridge (CommonJS — sandboxed preload cannot be ESM)
  scripts/dev.mjs        # dev orchestrator: tsc + Vite + Electron
  scripts/icons.mjs      # regenerates resources/icon.{png,ico} from the favicon
  resources/             # app icons (generated, committed) + tectonic/ (staged toolchain, gitignored)
  release/               # packaging output (gitignored)
```

## Development

```sh
npm install          # once, from the repository root
npm run desktop      # compiles the main process, starts Vite, launches Electron
```

UI changes hot-reload through Vite. Changes to `build/src/main.ts` require
restarting `npm run desktop`. DevTools: Ctrl+Shift+I (or View menu).

Electron 45 no longer downloads its binary during `npm install`; the first
`npm run desktop` fetches it automatically (`require('electron')` self-heals),
or run `npx install-electron` explicitly.

## Packaging

```sh
npm run dist:linux   # AppImage + .deb      -> build/release/
npm run dist:win     # NSIS installer + portable exe (run on Windows or via CI)
npm run dist         # all targets for the current platform
```

Each `dist` script first builds every workspace (kernel, renderer, UI via
Vite, main process via tsc), then runs electron-builder. The production UI
build (`packages/ui/dist`) is embedded as an extra resource and loaded from
`process.resourcesPath` by the main process.

### tkz-euclide toolchain (stage before packaging)

The desktop packages compile the tkz-euclide preview offline: the pinned
tectonic binary and the mini-bundle ship as extra resources. Stage them
into `resources/tectonic/` first (the directory's README has the exact
copy commands; in CI, add a download step before the `dist` jobs).
Without the staged toolchain the app still runs — the pane just reports
that compilation is unavailable.

Notes:

- **Windows builds** require a Windows host (or the CI workflow below);
  cross-building from Linux needs Wine, which we do not use.
- **AppImage** requires `libfuse2` at runtime on older distributions
  (Ubuntu ≤ 20.04, Manjaro); modern ones ship it or prefer the `.deb`.
  As a fallback: `./OpenGeo-*.AppImage --appimage-extract-and-run`.
- Icons are generated once (`npm run icons --workspace=desktop`) and
  committed; regenerating them requires the `sharp`/`png-to-ico` dev
  dependencies, which are installed with the workspace.

## CI

`.github/workflows/desktop.yml` builds both platforms natively:

- `ubuntu-latest` → AppImage + .deb
- `windows-latest` → NSIS installer + portable exe

It runs on version tags (`v*`) and via manual dispatch
(**Actions → Desktop builds → Run workflow**). Tagged runs attach the
artifacts to a GitHub release.

## Security posture

The renderer runs with `contextIsolation: true`, `nodeIntegration: false`,
and `sandbox: true`; there is no Node access in the renderer. The single
preload script (`src/preload.cts`) exposes one method — the tkz-euclide
compile bridge (`window.opengeo.compile`), handled in the main process by
the shared compile core. External links open in the default browser;
in-window navigation away from the app is blocked.

## Menu bar

The packaged app hides Electron's default menu bar: the UI provides its own
controls (Save/Open/undo/redo buttons, Ctrl+Z / Ctrl+Y shortcuts), and the
canvas has its own zoom/pan. Dev mode keeps the standard menu so DevTools
and reload remain one keystroke away. If a menu ever becomes necessary in
production (e.g. a custom File menu wired to the kernel), build one with
`Menu.buildFromTemplate` instead of restoring the default.