#!/bin/sh
# Fetch the tectonic binary into .tools/ (persistent, gitignored) if it is
# not there yet. Run from anywhere; the script resolves the repo root.
#
# Platform detection picks the right release asset:
#   Linux x86_64/aarch64 (static musl), macOS x86_64/aarch64, Windows
#   x86_64 (via Git Bash's tar, which extracts the zip).
#
# After installing, compile with the project-local package cache (first
# compile on a fresh cache downloads the tkz-euclide bundle; later ones
# work offline with --only-cached):
#
#   XDG_CACHE_HOME="$PWD/.tools/cache" .tools/tectonic construction.tex
#
# The cache layout is $XDG_CACHE_HOME/tectonic — point XDG_CACHE_HOME at
# the PARENT of the directory holding the cache contents.
set -e
cd "$(dirname "$0")/.."
mkdir -p .tools
if [ -x .tools/tectonic ] || [ -x .tools/tectonic.exe ]; then
  BIN=.tools/tectonic; [ -x .tools/tectonic.exe ] && BIN=.tools/tectonic.exe
  echo "tectonic present: $($BIN --version)"
  exit 0
fi
version=0.17.0
os=$(uname -s | tr 'A-Z' 'a-z')
arch=$(uname -m)
case "$os" in
  linux)
    case "$arch" in
      x86_64) platform="x86_64-unknown-linux-musl" ;;
      aarch64 | arm64) platform="aarch64-unknown-linux-musl" ;;
      *) echo "error: no tectonic asset for linux/$arch" >&2; exit 1 ;;
    esac
    ext="tar.gz"
    ;;
  darwin)
    case "$arch" in
      x86_64) platform="x86_64-apple-darwin" ;;
      arm64 | aarch64) platform="aarch64-apple-darwin" ;;
      *) echo "error: no tectonic asset for darwin/$arch" >&2; exit 1 ;;
    esac
    ext="tar.gz"
    ;;
  msys* | mingw* | cygwin* | windows*)
    # Git Bash on Windows: the zip extracts with bsdtar (tar -xf).
    platform="x86_64-pc-windows-msvc"
    ext="zip"
    ;;
  *)
    echo "error: unsupported platform: $os/$arch" >&2
    exit 1
    ;;
esac
base="tectonic-${version}-${platform}"
url="https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${version}/${base}.${ext}"
archive=".tools/${base}.${ext}"
echo "downloading tectonic ${version} (${platform}) ..."
# node is the one downloader guaranteed everywhere (no curl/wget in the
# dev container); on other machines curl works just as well.
node -e '
fetch(process.argv[1]).then((r) => {
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.arrayBuffer();
}).then((b) => require("fs").writeFileSync(process.argv[2], Buffer.from(b)))
' "$url" "$archive"
case "$ext" in
  tar.gz) tar -xzf "$archive" -C .tools ;;
  zip)
    # Git Bash ships GNU tar, which cannot read zips (and shadows the
    # system bsdtar in PATH) — extract with the system bsdtar, or fall
    # back to PowerShell's Expand-Archive.
    if [ -x /c/Windows/System32/tar.exe ]; then
      /c/Windows/System32/tar.exe -xf "$archive" -C .tools
    elif command -v powershell.exe >/dev/null 2>&1; then
      win_archive=$(cygpath -w "$PWD/$archive")
      win_tools=$(cygpath -w "$PWD/.tools")
      powershell.exe -NoProfile -Command \
        "Expand-Archive -Force -LiteralPath '$win_archive' -DestinationPath '$win_tools'"
    else
      echo "error: cannot extract the Windows zip (need bsdtar or PowerShell)" >&2
      exit 1
    fi
    ;;
esac
rm -f "$archive"
if [ "$ext" = "zip" ]; then
  # The Windows asset extracts to tectonic.exe.
  [ -f .tools/tectonic.exe ] || { echo "error: tectonic.exe missing after extraction" >&2; exit 1; }
else
  chmod +x .tools/tectonic
fi
echo "installed: $(.tools/tectonic --version 2>/dev/null || .tools/tectonic.exe --version)"