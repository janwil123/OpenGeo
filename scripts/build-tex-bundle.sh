#!/usr/bin/env bash
#
# Build the offline mini-bundle (.tools/bundle) that scripts/verify-tkz.sh
# — and later the VPS compile service and the desktop packages — compile
# with: the tectonic package tree for exactly the packages the probe
# construction needs, with the tkz-euclide from third_party/, plus the
# SHA256SUM manifest tectonic requires for --bundle directories.
#
# The bundle content is bounded by the exporter's vocabulary: regenerate
# it whenever the exporter grows. scripts/verify-tkz.sh then fails loudly
# if a package is missing.
#
# Network is needed when the probe uses packages that are not in the cache
# (.tools/cache) yet, as on the first run; otherwise it works offline. The TeX
# *format* is not part of the bundle — tectonic regenerates it from the
# bundle on a cold cache (~1-2 s); ship a warm cache for fast compiles.
#
# Usage: ./scripts/build-tex-bundle.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

TECTONIC="$ROOT/.tools/tectonic"
BUNDLE="$ROOT/.tools/bundle"

# The binary is tectonic.exe on Windows, tectonic elsewhere.
if [ -x "$ROOT/.tools/tectonic.exe" ]; then
  TECTONIC="$ROOT/.tools/tectonic.exe"
fi

if [ ! -x "$TECTONIC" ]; then
  echo "error: $TECTONIC not found — run scripts/get-tectonic.sh first" >&2
  exit 1
fi

TKZ="$ROOT/third_party/tkz-euclide"
CACHE="$ROOT/.tools/cache"
# TECTONIC_CACHE_DIR: tectonic's platform-independent cache override. The
# native Windows binary needs a Windows-style path — MSYS2 converts
# argument paths but NOT environment values — while bash keeps the POSIX one.
if [ "${OS:-}" = "Windows_NT" ]; then
  export TECTONIC_CACHE_DIR="$(cygpath -w "$CACHE")"
else
  export TECTONIC_CACHE_DIR="$CACHE"
fi

# Compile the probe, so that the cache holds every file it needs. Files next
# to the document come first: that is how our tkz-euclide is used.
echo "building kernel + renderer ..."
npm run build --workspace=kernel --workspace=renderer
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
cp "$TKZ"/tkz-* "$WORK"/
node scripts/tex-probe.mjs "$WORK/construction.tex"
echo "compiling the probe (cache: $CACHE) ..."
if ! (cd "$WORK" && "$TECTONIC" --only-cached construction.tex >/dev/null 2>&1); then
  echo "downloading the missing packages (needs network) ..."
  # Keep the toolchain output for the log when this fails — discarding it
  # hides the one piece of diagnostics that matters.
  if ! LOG=$(cd "$WORK" && "$TECTONIC" construction.tex 2>&1); then
    echo "error: compiling the probe failed:" >&2
    echo "$LOG" >&2
    exit 1
  fi
fi

# The largest bundle data directory is the one the probe populated.
# (|| true: under `pipefail` a failing du — e.g. a non-matching glob —
# would otherwise kill the script silently; the empty-DATA check below
# reports it with the cache location instead.)
DATA=$(du -s "$CACHE"/bundles/data/*/ 2>/dev/null | sort -n | tail -1 | cut -f2 || true)
if [ -z "$DATA" ]; then
  echo "error: no bundle data in $CACHE — the warm-up did not run?" >&2
  exit 1
fi

rm -rf "$BUNDLE"
mkdir -p "$BUNDLE"
cp -a "$DATA"/. "$BUNDLE"/
rm -f "$BUNDLE"/tkz-*
cp "$TKZ"/tkz-* "$BUNDLE"/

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