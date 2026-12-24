#!/usr/bin/env bash
#
# Deploy the OpenGeo web app to the VPS.
#
# The app is a static single-page app: we build it here, then copy the
# production bundle to the VPS, where Caddy serves it (no Node.js needed
# on the server). See deploy/README.md for the one-time server setup.
#
# Usage:
#   ./deploy/deploy.sh                 # build + copy
#   ./deploy/deploy.sh --skip-build    # copy only (reuse the last build)
#   ./deploy/deploy.sh --verify        # run scripts/verify-tkz.sh first
#
# Configuration: put your actual values in deploy/config.sh (gitignored —
# it holds the VPS username, SSH port and directory). Values already set in
# the environment take precedence over the file. Alternatively, edit the
# generic defaults below.
#
# Example:
#   DEPLOY_HOST=jan@203.0.113.10 ./deploy/deploy.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$REPO_ROOT/packages/ui/dist"

# Local, uncommitted deployment settings (DEPLOY_HOST/DEPLOY_PORT/DEPLOY_DIR).
CONFIG_FILE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/config.sh"
if [[ -f "$CONFIG_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$CONFIG_FILE"
fi

DEPLOY_HOST="${DEPLOY_HOST:-opengeo@your-vps}"
DEPLOY_PORT="${DEPLOY_PORT:-22}"
DEPLOY_DIR="${DEPLOY_DIR:-/srv/opengeo}"

SKIP_BUILD=0
VERIFY=0
for arg in "$@"; do
  case "$arg" in
    --skip-build) SKIP_BUILD=1 ;;
    --verify) VERIFY=1 ;;
    *) echo "error: unknown option: $arg" >&2; exit 1 ;;
  esac
done

command -v rsync >/dev/null || { echo "error: rsync is not installed" >&2; exit 1; }

cd "$REPO_ROOT"

if [[ "$VERIFY" -eq 1 ]]; then
  echo "==> Verifying the tkz-euclide exporter (probe construction)"
  ./scripts/verify-tkz.sh
fi

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Building the production bundle (kernel, renderer, ui)"
  npm run build -w kernel -w renderer -w ui
fi

[[ -f "$DIST_DIR/index.html" ]] || {
  echo "error: no build found in packages/ui/dist — run without --skip-build" >&2
  exit 1
}

echo "==> Ensuring $DEPLOY_DIR exists on $DEPLOY_HOST:$DEPLOY_PORT"
ssh -p "$DEPLOY_PORT" "$DEPLOY_HOST" "mkdir -p '$DEPLOY_DIR'"

echo "==> Copying packages/ui/dist -> $DEPLOY_HOST:$DEPLOY_DIR (ssh port $DEPLOY_PORT)"
# -a preserves timestamps/modes; --delete removes files that no longer
# exist locally, so the remote never accumulates stale bundles.
# --exclude=/compile-service protects the tkz-euclide compile stack
# (deployed by deploy-compile.sh) from the --delete sweep: without it, an
# app deploy deletes the directory out from under the running service.
rsync -az --delete --exclude=/compile-service --human-readable -e "ssh -p $DEPLOY_PORT" \
  "$DIST_DIR"/ "$DEPLOY_HOST:$DEPLOY_DIR/"

echo
echo "==> Deployed. Caddy should now serve $DEPLOY_DIR."
echo "    (Caddy site config: see deploy/Caddyfile.snippet)"