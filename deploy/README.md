# Deploying OpenGeo to a VPS

The web app is a **static single-page app** — the Vite production build is
plain HTML/CSS/JS with no server component. Deployment therefore needs
nothing on the server except a directory and Caddy; no Node.js, no
processes to keep alive. (The optional tkz-euclide compile service below
is the one exception — the app works fine without it; the pane then
shows only the source.)

`deploy.sh` builds the app locally and copies the bundle to the VPS with
`rsync`; [Caddyfile.snippet](./Caddyfile.snippet) is the Caddy site config.

## One-time server setup

1. **DNS** — point the subdomain at the VPS (A/AAAA record for
   `opengeo.varamu.eu`). Caddy handles HTTPS automatically once DNS
   resolves.

2. **Deploy user + directory** (as root or with sudo): 

   ```bash
   sudo useradd -m -s /bin/bash deployuser   # or reuse an existing user
   sudo mkdir -p /srv/opengeo
   sudo chown deployuser:deployuser /srv/opengeo  # the deploy user must write here
   ```

   Allow key-based SSH login for that user if you don't have it yet:

   ```bash
   ssh-copy-id -p <SSH_PORT> <USER>@<HOST>
   # (or manually append your key to ~/.ssh/authorized_keys on the VPS)
   ```

3. **Caddy site** — add [Caddyfile.snippet](./Caddyfile.snippet) to your
   Caddyfile (adjust hostname and `root`), then:

   ```bash
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```

   Caddy runs as root or the `caddy` user and only needs to *read* the
   directory — world-readable files (the rsync default) are fine.

## Deploying

Your VPS details (username, SSH port, directory) live in
`deploy/config.sh` — **gitignored**, so they never enter the repository:

```bash
cat > deploy/config.sh <<'EOF'
DEPLOY_HOST=deployuser@your-vps.example.com
DEPLOY_PORT=22
DEPLOY_DIR=/srv/opengeo
EOF
```

Then, from the repository root:

```bash
./deploy/deploy.sh
```

Settings, in order of precedence: environment variables > `config.sh` >
the generic defaults in `deploy.sh` (`opengeo@your-vps`, port 22,
`/srv/opengeo`).

| | |
| --- | --- |
| `DEPLOY_HOST` | `user@host` of the VPS |
| `DEPLOY_PORT` | SSH port |
| `DEPLOY_DIR` | directory Caddy serves |
| `--skip-build` | copy the existing `packages/ui/dist` without rebuilding |
| `--verify` | run `scripts/verify-tkz.sh` (probe compiles offline) before building |

The script runs `npm run build -w kernel -w renderer -w ui`, checks the
output, then rsyncs `packages/ui/dist/` to the VPS with `--delete` (stale
files from previous deploys are removed).

## Compile service (tkz-euclide preview)

The app's tkz-euclide pane shows the *compiled* drawing: the generated
LaTeX is POSTed to `/api/compile`, which runs the pinned **tectonic**
binary against the offline mini-bundle and returns the PDF. In
development the same endpoint is served by the Vite dev middleware; on
the VPS it is [compile-service.mjs](./compile-service.mjs) behind Caddy.
Both use the same compilation core (`packages/compile`) — one
implementation everywhere.

The endpoint is public and TeX can read and write files, so every compile
runs in a **bubblewrap sandbox**: an empty filesystem with only the
tectonic binary, the bundle and the format cache (all read-only) plus a
temporary work directory, and no network. The service refuses to start if
the sandbox does not work. It also limits the queue, the requests per
client, and (through systemd) memory and CPU. `scripts/verify-sandbox.mjs`
tests the isolation.

### Upgrading from `/srv/opengeo/compile-service`

Earlier versions ran **unsandboxed**, from inside the web root, as a user
that could change the service's own code. Stop the old service, follow the
setup below, then remove the old directory (the next `deploy.sh` also
deletes it, as it no longer excludes it):

```bash
sudo systemctl disable --now opengeo-compile
# ... the setup below ...
sudo rm -r /srv/opengeo/compile-service
```

### One-time server setup

1. **Packages** — Node.js ≥ 20 at `/usr/bin/node` and bubblewrap at
   `/usr/bin/bwrap` (`sudo apt install nodejs bubblewrap`, or `sudo pacman
   -S nodejs bubblewrap`). There is no `npm install` on the server.

2. **User and directory** — the code belongs to the deploy user; the
   service runs as a separate user that cannot change it:

   ```bash
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin opengeo-compile
   sudo install -d -o deployuser -m 755 /srv/opengeo-compile
   ```

3. **Compile stack** — from the repository root (this needs `.tools/`
   locally: `scripts/get-tectonic.sh` + `scripts/build-tex-bundle.sh`):

   ```bash
   ./deploy/deploy-compile.sh
   ```

   To use another directory, set `COMPILE_DIR` in `deploy/config.sh` (not
   inside `DEPLOY_DIR`, which Caddy serves) and adjust the unit's paths.
   Then, on the VPS:

   ```bash
   sudo cp /srv/opengeo-compile/opengeo-compile.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now opengeo-compile
   curl -s http://127.0.0.1:8799/health   # → "opengeo compile service ok"
   ```

   The first start takes a little longer: it generates the LaTeX format.

4. **Caddy** — add the `/api/compile*` reverse-proxy from
   [Caddyfile.snippet](./Caddyfile.snippet) to your site block, then
   `sudo caddy validate --config /etc/caddy/Caddyfile` and reload.

### Troubleshooting the sandbox

If the service does not start, `sudo journalctl -u opengeo-compile -n 50`
shows why. bubblewrap needs unprivileged user namespaces; Ubuntu 23.10 and
later restrict them through AppArmor ("setting up uid map: Permission
denied"). Allow them for bubblewrap only, with a profile:

```bash
sudo tee /etc/apparmor.d/bwrap >/dev/null <<'EOF'
abi <abi/4.0>,
include <tunables/global>
profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
}
EOF
sudo apparmor_parser -r /etc/apparmor.d/bwrap
```

### Keeping the toolchain in sync

The tectonic binary and the bundle are *pinned artifacts* under
`/srv/opengeo-compile/`, not system packages — OS updates never
touch them. When the exporter's vocabulary grows (new tkz commands),
refresh and redeploy:

```bash
./scripts/build-tex-bundle.sh    # refresh the bundle for the new vocabulary
./scripts/verify-tkz.sh          # the gate: the probe compiles offline
./deploy/deploy-compile.sh       # ship it, then restart the service
```

The version of tkz-euclide is the one in `third_party/tkz-euclide/`.

`scripts/verify-tkz.sh` (also available as `deploy.sh --verify`) is the
gate: it compiles the probe construction offline and fails on invalid
syntax, a missing package, or an exporter regression.

## Notes

- The Vite build uses **relative asset paths**, so the app also works under
  a sub-path (e.g. `example.com/opengeo/`) if you ever prefer that over a
  subdomain — only the Caddy `root`/`handle_path` would need adjusting.
- Only the `ui` package is deployed; kernel/renderer are bundled into it,
  and the Electron `build/` package is desktop-only.
- Deploys are atomic-ish in practice: `--delete` plus hashed asset
  filenames mean a browser either gets the old or the new bundle, never a
  mix (index.html is `no-cache`).