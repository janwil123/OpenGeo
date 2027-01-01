#!/usr/bin/env bash
#
# Verify the tkz-euclide exporter end to end: build the probe construction
# (scripts/tex-probe.mjs), export it to LaTeX and compile it with tectonic
# against the offline mini-bundle (.tools/bundle), on a cold cache.
#
# Fails on:
#   - a kernel/renderer build error,
#   - any LaTeX/tectonic error (invalid tkz syntax, incomplete bundle),
#   - a missing expected native command (the exporter silently regressed
#     to a coordinate fallback).
#
# Run after exporter changes, at deploy time, or on a schedule — a
# scheduled run also catches tkz-euclide bundle drift on the machine.
#
# Prerequisites: scripts/get-tectonic.sh and scripts/build-tex-bundle.sh.
#
# Usage: ./scripts/verify-tkz.sh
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
if [ ! -f "$BUNDLE/SHA256SUM" ]; then
  echo "error: mini-bundle not found — run scripts/build-tex-bundle.sh first" >&2
  exit 1
fi

cmp -s "$ROOT/third_party/tkz-euclide/tkz-euclide.sty" "$BUNDLE/tkz-euclide.sty" || {
  echo "error: the mini-bundle has another tkz-euclide than third_party/ — run scripts/build-tex-bundle.sh" >&2
  exit 1
}

echo "building kernel + renderer ..."
npm run build --workspace=kernel --workspace=renderer >/dev/null

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

node scripts/tex-probe.mjs "$WORK/construction.tex"

echo "compiling with tectonic (cold cache, offline bundle) ..."
(
  cd "$WORK"
  # TECTONIC_CACHE_DIR: tectonic's platform-independent cache override —
  # an empty directory here forces the cold-cache path on every OS.
  TECTONIC_CACHE_DIR="$WORK/cache" "$TECTONIC" --bundle "$BUNDLE" construction.tex
)
# Once more with the other right-angle mark.
node scripts/tex-probe.mjs "$WORK/arc-dot.tex" arc-dot
(
  cd "$WORK"
  TECTONIC_CACHE_DIR="$WORK/cache" "$TECTONIC" --bundle "$BUNDLE" arc-dot.tex
)
grep -qF '\tkzMarkRightAngle[german' "$WORK/arc-dot.tex" || {
  echo "error: arc-and-dot right-angle mark missing from the export" >&2
  exit 1
}
[ -f "$WORK/construction.pdf" ] || { echo "error: no PDF produced" >&2; exit 1; }

# The export must contain the native constructions, not fallbacks. (If
# this list grows, keep scripts/tex-probe.mjs in sync.)
echo "checking the export for expected native commands ..."
for pattern in \
  '\tkzInterLL(Q,aux' \
  '\tkzInterLC' \
  '\tkzInterCC' \
  '\tkzDefTriangleCenter[in]' \
  '\tkzDefTriangleCenter[circum]' \
  '\tkzDefPointBy[rotation=' \
  '\tkzDefPointBy[homothety=' \
  '\def\sliderv{30}' \
  'ratio \fpeval{(-\sliderv)/20+1}' \
  '\tkzDefPointBy[projection=onto' \
  '\tkzDefMidPoint' \
  '\tkzDrawArc[R with nodes,line width=0.2pt,color=black]' \
  '\tkzLabelAngle[' \
  '{$\alpha_1$}' \
  '{$90^{\circ}-2\alpha_1^{\prime}$}' \
  '\draw[shift={(A)}' \
  '\tkzMarkRightAngle[size=' \
  '\tkzDrawSegments[dash pattern=on 4.5pt off 4.5pt,line width=0.6pt,color=gray](' \
  '[dash dot,line width=0.1pt' \
  '\tkzDrawLine[' \
  '\tkzDrawCircle[' \
  '\tkzDefShiftPoint[' \
  '\node[label style] at ($(Q)+(-11.34pt,11.34pt)$) {$Q$}'
do
  grep -qF -- "$pattern" "$WORK/construction.tex" || {
    echo "error: expected command missing from the export: $pattern" >&2
    exit 1
  }
done

echo "OK: probe compiles offline and every expected native construction is present"