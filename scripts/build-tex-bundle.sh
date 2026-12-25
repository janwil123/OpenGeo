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
BUNDLE="$ROOT/.tools/bundle"

# The binary is tectonic.exe on Windows, tectonic elsewhere.
if [ -x "$ROOT/.tools/tectonic.exe" ]; then
  TECTONIC="$ROOT/.tools/tectonic.exe"
fi

if [ ! -x "$TECTONIC" ]; then
  echo "error: $TECTONIC not found — run scripts/get-tectonic.sh first" >&2
  exit 1
fi

# Locate the tectonic cache. On Windows tectonic caches under
# %LOCALAPPDATA% — and the known-folders API does not reliably honour an
# environment override, so after warming we check both the redirected and
# the real location. Elsewhere the XDG cache applies.
CACHE=""
for candidate in \
  "${XDG_CACHE_HOME:-}/tectonic" \
  "$HOME/.cache/tectonic"
do
  if [ -d "$candidate/bundles/data" ]; then
    CACHE="$candidate"
    break
  fi
done

# Warm the cache once (online): compile the probe with the default bundle.
if [ -z "$CACHE" ]; then
  echo "warming the tectonic cache (one time, needs network) ..."
  # Step-by-step narration: a silent exit in a CI log is maddening to
  # diagnose, and every command below can fail on an unfamiliar platform.
  echo "warm-up: ROOT=$ROOT"
  echo "warm-up: TECTONIC=$TECTONIC (OS=${OS:-unset}, LOCALAPPDATA=${LOCALAPPDATA:+set})"
  echo "warm-up: building kernel + renderer"
  npm run build --workspace=kernel --workspace=renderer
  WORK=$(mktemp -d)
  trap 'rm -rf "$WORK"' EXIT
  WARM_CACHE_ALT=""
  if [ -n "${LOCALAPPDATA:-}" ] && [ "${OS:-}" = "Windows_NT" ]; then
    # Windows: tectonic caches under %LOCALAPPDATA%. Redirect it into the
    # repo for tidiness — but the override may be ignored, so remember the
    # real location and check both after warming. The native binary needs
    # a Windows-style path (MSYS2 converts argument paths but NOT
    # environment values); bash keeps using the POSIX one.
    real_local="$LOCALAPPDATA"
    local_app_posix="$ROOT/.tools/localapp"
    mkdir -p "$local_app_posix"
    export LOCALAPPDATA="$(cygpath -w "$local_app_posix")"
    CACHE="$(cygpath -u "$real_local")/tectonic"
    WARM_CACHE_ALT="$local_app_posix/tectonic"
  else
    export XDG_CACHE_HOME="${XDG_CACHE_HOME:-$HOME/.cache}"
    CACHE="$XDG_CACHE_HOME/tectonic"
  fi
  echo "warm-up: compiling the probe (cache candidates: $CACHE${WARM_CACHE_ALT:+, $WARM_CACHE_ALT})"
  # Keep the toolchain output for the log when the warm-up fails —
  # discarding it hides the one piece of diagnostics that matters.
  if ! WARM_LOG=$( cd "$WORK" \
      && node "$ROOT/scripts/tex-probe.mjs" construction.tex \
      && "$TECTONIC" construction.tex 2>&1 ); then
    echo "error: the tectonic warm-up compile failed:" >&2
    echo "$WARM_LOG" >&2
    exit 1
  fi
  echo "warm-up: done"
  rm -rf "$WORK"
  trap - EXIT

  # Whichever candidate tectonic actually populated.
  FOUND=""
  for candidate in "$CACHE" "$WARM_CACHE_ALT"; do
    if [ -n "$candidate" ] && [ -d "$candidate/bundles/data" ]; then
      FOUND="$candidate"
      break
    fi
  done
  if [ -z "$FOUND" ]; then
    echo "error: tectonic populated no cache under:" >&2
    echo "  $CACHE" >&2
    if [ -n "$WARM_CACHE_ALT" ]; then
      echo "  $WARM_CACHE_ALT" >&2
    fi
    exit 1
  fi
  CACHE="$FOUND"
  echo "warm-up: cache found at $CACHE"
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