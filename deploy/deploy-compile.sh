#!/usr/bin/env bash
#
# Deploy the tkz-euclide compile stack to the VPS: the compile service,
# the shared compile core, the pinned tectonic binary and the offline
# mini-bundle — everything under $COMPILE_DIR (/srv/opengeo-compile).
#
# This is the production counterpart of the local .tools/ setup: after
# this script, install the systemd unit (deploy/opengeo-compile.service)
# and add the Caddy reverse-proxy line (deploy/Caddyfile.snippet) — see
# deploy/README.md.
#
# Prerequisites (local): scripts/get-tectonic.sh and
# scripts/build-tex-bundle.sh must have produced .tools/tectonic and
# .tools/bundle.
#
# Usage: ./deploy/deploy-compile.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_DIR_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

CONFIG_FILE="$DEPLOY_DIR_SCRIPT/config.sh"
if [[ -f "$CONFIG_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$CONFIG_FILE"
fi

DEPLOY_HOST="${DEPLOY_HOST:-opengeo@your-vps}"
DEPLOY_PORT="${DEPLOY_PORT:-22}"
DEPLOY_DIR="${DEPLOY_DIR:-/srv/opengeo}"
# Outside the web root ($DEPLOY_DIR), so that Caddy never serves it.
COMPILE_DIR="${COMPILE_DIR:-/srv/opengeo-compile}"

command -v rsync >/dev/null || { echo "error: rsync is not installed" >&2; exit 1; }

cd "$REPO_ROOT"

[[ -x .tools/tectonic ]] || {
  echo "error: .tools/tectonic not found — run scripts/get-tectonic.sh first" >&2
  exit 1
}
[[ -f .tools/bundle/SHA256SUM ]] || {
  echo "error: .tools/bundle not found — run scripts/build-tex-bundle.sh first" >&2
  exit 1
}
# Always rebuild: a stale dist/ would silently deploy old code.
echo "==> Building packages/compile"
npm run build --workspace=compile

case "${COMPILE_DIR%/}/" in
  "${DEPLOY_DIR%/}"/*)
    echo "error: COMPILE_DIR ($COMPILE_DIR) must not be inside the web root ($DEPLOY_DIR)" >&2
    exit 1
    ;;
esac

REMOTE_DIR="${COMPILE_DIR%/}"

echo "==> Checking $REMOTE_DIR on $DEPLOY_HOST:$DEPLOY_PORT"
ssh -p "$DEPLOY_PORT" "$DEPLOY_HOST" "test -d '$REMOTE_DIR' && test -w '$REMOTE_DIR'" || {
  echo "error: $REMOTE_DIR is missing or not writable on the VPS — create it once, as root:" >&2
  echo "  sudo install -d -o ${DEPLOY_HOST%@*} -m 755 $REMOTE_DIR" >&2
  exit 1
}

echo "==> Copying the compile stack -> $DEPLOY_HOST:$REMOTE_DIR"
# The service file, the compile core, the binary, the bundle and the unit.
rsync -av -e "ssh -p $DEPLOY_PORT" deploy/compile-service.mjs "$DEPLOY_HOST:$REMOTE_DIR/service.mjs"
rsync -av -e "ssh -p $DEPLOY_PORT" deploy/opengeo-compile.service "$DEPLOY_HOST:$REMOTE_DIR/opengeo-compile.service"
rsync -av -e "ssh -p $DEPLOY_PORT" --delete packages/compile/dist/ "$DEPLOY_HOST:$REMOTE_DIR/compile-core/"
rsync -av -e "ssh -p $DEPLOY_PORT" .tools/tectonic "$DEPLOY_HOST:$REMOTE_DIR/tectonic"
rsync -av -e "ssh -p $DEPLOY_PORT" --delete .tools/bundle/ "$DEPLOY_HOST:$REMOTE_DIR/bundle/"

ssh -p "$DEPLOY_PORT" "$DEPLOY_HOST" "chmod +x '$REMOTE_DIR/tectonic' && chmod -R go-w,a+rX '$REMOTE_DIR'"

# Verify the whole stack landed — a partial deploy is much harder to
# diagnose later (the service starts, then every compile fails).
ssh -p "$DEPLOY_PORT" "$DEPLOY_HOST" \
  "test -x '$REMOTE_DIR/tectonic' \
   && test -f '$REMOTE_DIR/bundle/SHA256SUM' \
   && test -f '$REMOTE_DIR/service.mjs' \
   && test -f '$REMOTE_DIR/compile-core/index.js'" || {
  echo "error: the compile stack did not land completely on the VPS" >&2
  exit 1
}

cat <<EOF

==> Compile stack deployed to $DEPLOY_HOST:$REMOTE_DIR

Next, on the VPS (first time: see "One-time server setup" in deploy/README.md):

  sudo cp $REMOTE_DIR/opengeo-compile.service /etc/systemd/system/
  sudo systemctl daemon-reload
  sudo systemctl restart opengeo-compile
  curl -s http://127.0.0.1:8799/health   # → "opengeo compile service ok"

If it does not start: sudo journalctl -u opengeo-compile -n 50
EOF
