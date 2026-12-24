#!/usr/bin/env bash
#
# Build the offline mini-bundle (.tools/bundle) that scripts/verify-tkz.sh
# — and later the VPS compile service and the desktop packages — compile
# with: the tectonic package tree for exactly the packages the probe
# construction needs, plus the SHA256SUM manifest tectonic requires for
# --bundle directories.
#
# The bundle content is bounded by the exporter's vocabulary: regenerate
# it whenever the exporter grows. scripts/verify-tkz.sh then fails loudly
# if a package is missing.
#
# The first run needs network (it warms the tectonic cache with the
# probe's packages); later runs rebuild from the cache offline. The TeX
# *format* is not part of the bundle — tectonic regenerates it from the
# bundle on a cold cache (~1-2 s); ship a warm cache for fast compiles.
#
# Usage: ./scripts/build-tex-bundle.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

TECTONIC="$ROOT/.tools/tectonic"
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/tectonic"
BUNDLE="$ROOT/.tools/bundle"

if [ ! -x "$TECTONIC" ]; then
  echo "error: $TECTONIC not found — run scripts/get-tectonic.sh first" >&2
  exit 1
fi

# Warm the cache once (online): compile the probe with the default bundle.
if [ ! -d "$CACHE/bundles/data" ]; then
  echo "warming the tectonic cache (one time, needs network) ..."
  npm run build --workspace=kernel --workspace=renderer >/dev/null
  WORK=$(mktemp -d)
  trap 'rm -rf "$WORK"' EXIT
  ( cd "$WORK" && node "$ROOT/scripts/tex-probe.mjs" construction.tex \
      && "$TECTONIC" construction.tex >/dev/null )
  rm -rf "$WORK"
  trap - EXIT
fi

# The largest bundle data directory is the one the probe populated.
DATA=$(du -s "$CACHE"/bundles/data/*/ 2>/dev/null | sort -n | tail -1 | cut -f2)
if [ -z "$DATA" ]; then
  echo "error: no bundle data in $CACHE — the warm-up did not run?" >&2
  exit 1
fi

rm -rf "$BUNDLE"
mkdir -p "$BUNDLE"
cp -a "$DATA"/. "$BUNDLE"/

# The manifest tectonic requires for a --bundle directory.
if command -v sha256sum >/dev/null 2>&1; then
  SUM=sha256sum
elif command -v shasum >/dev/null 2>&1; then
  SUM="shasum -a 256"
else
  echo "error: need sha256sum or shasum to build the manifest" >&2
  exit 1
fi
(
  cd "$BUNDLE"
  find . -type f ! -name SHA256SUM -print0 | xargs -0 $SUM | sed 's|^\./||' > SHA256SUM
)

echo "mini-bundle: $(wc -l < "$BUNDLE/SHA256SUM" | tr -d ' ') files, $(du -sh "$BUNDLE" | cut -f1) → .tools/bundle"