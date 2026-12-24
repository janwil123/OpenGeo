#!/bin/sh
# Fetch the tectonic binary into .tools/ (persistent, gitignored) if it is
# not there yet. Run from anywhere; the script resolves the repo root.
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
if [ -x .tools/tectonic ]; then
  echo "tectonic present: $(.tools/tectonic --version)"
  exit 0
fi
version=0.17.0
tarball=".tools/tectonic.tar.gz"
url="https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${version}/tectonic-${version}-x86_64-unknown-linux-musl.tar.gz"
echo "downloading tectonic ${version} ..."
# node is the one downloader guaranteed here (no curl/wget in the dev
# container); on other machines curl works just as well.
node -e '
fetch(process.argv[1]).then((r) => {
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.arrayBuffer();
}).then((b) => require("fs").writeFileSync(process.argv[2], Buffer.from(b)))
' "$url" "$tarball"
tar -xzf "$tarball" -C .tools
rm -f "$tarball"
chmod +x .tools/tectonic
echo "installed: $(.tools/tectonic --version)"