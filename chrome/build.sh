#!/usr/bin/env bash
# Assemble from the shared source; never copy the dictionary or a local account config.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build
tmp=$(mktemp -d build/replik.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
if [[ -e dist && ! -f dist/.replik-build ]]; then
  echo "Not replacing an unrecognized chrome/dist directory." >&2
  exit 1
fi
cp -R ../extension/{icons,lib,pages,reader,ui,youtube,background.js} "$tmp/"
cp manifest.json worker.js translate.js offscreen.html translate.html "$tmp/"
printf '{}\n' > "$tmp/wortgarten.json"
mkdir -p "$tmp/dict/e"
ln ../extension/dict/*.{bin,json} "$tmp/dict/"
ln ../extension/dict/e/*.bin "$tmp/dict/e/"
touch "$tmp/.replik-build"
if [[ -d dist ]]; then mv dist "$tmp.old"; fi
mv "$tmp" dist || { if [[ -d "$tmp.old" ]]; then mv "$tmp.old" dist; fi; exit 1; }
rm -rf "$tmp.old"
echo "Replik: $PWD/dist"
