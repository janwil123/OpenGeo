# compile

The tkz-euclide compilation core: runs the pinned **tectonic** binary on
generated LaTeX against the offline mini-bundle
(`tectonic --bundle <bundle> construction.tex` → `construction.pdf`).

One implementation, three consumers — all of them resolve the binary and
bundle the same way and call the same `compileTex()`:

| Consumer | Where it runs |
| --- | --- |
| Vite dev middleware (`packages/ui/vite.config.ts`, `POST /api/compile`) | the dev container / machine |
| Compile service (`deploy/compile-service.mjs`, behind Caddy) | the VPS |
| Electron main process (`build/src/main.ts`, IPC `opengeo:compile`) | desktop apps |

The toolchain itself is **not** part of this package — it lives in the
gitignored `.tools/` directory during development and is installed
separately per environment:

- `scripts/get-tectonic.sh` — the pinned tectonic binary (→ `.tools/tectonic`)
- `scripts/build-tex-bundle.sh` — the offline mini-bundle (→ `.tools/bundle`)
- `scripts/verify-tkz.sh` — end-to-end check (probe construction compiles)

On Linux, `compileTex()` can run tectonic in a bubblewrap sandbox (the
`sandbox` option). The VPS service always does, because it compiles input
from strangers; `scripts/verify-sandbox.mjs` tests the isolation with the
real toolchain. The desktop apps and the dev middleware do not use it.

The package has no runtime dependencies and no unit tests of its own: it is
verified through `scripts/verify-tkz.sh`, which exercises the whole
export → compile path.