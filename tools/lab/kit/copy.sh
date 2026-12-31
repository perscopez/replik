#!/bin/bash
# copy.sh <name> <repo or worktree>: silent test copy of its extension; prints the folder. REPLIK_FINGER=1 makes the copy behave like a touch screen (coarse pointer, no hover, touch points)
set -eu
KIT="$(cd "$(dirname "$0")" && pwd)"; RUN="${REPLIK_RUN:-/tmp/replik-lab}"; to="$RUN/$1/ext"; src="$2/extension"
[ -f "$src/manifest.json" ] || { echo "no extension in $2" >&2; exit 1; }
rm -rf "$to"; mkdir -p "$RUN/$1"; cp -Rc "$src" "$to"
printf '{"url":"http://127.0.0.1:%s","key":"sb_publishable_test"}' "${REPLIK_GARDEN_PORT:-8791}" > "$to/wortgarten.json"
/usr/bin/sed -i '' 's/new SpeechSynthesisUtterance(\([a-z]*\))/Object.assign(new SpeechSynthesisUtterance(\1), { volume: 0 })/' "$to/lib/core.js"
grep -q "volume: 0" "$to/lib/core.js" || { echo "NOT SILENT: lib/core.js changed, fix copy.sh first" >&2; exit 1; }
cat "$KIT/hush.js" "$to/lib/core.js" > "$to/lib/core.tmp" && mv "$to/lib/core.tmp" "$to/lib/core.js"
cp "$KIT/mute.js" "$KIT/mute-iso.js" "$to/"
for f in "$to"/pages/*.html; do perl -0pi -e 's#(<script )#<script src="../mute.js"></script>\n$1#' "$f"; done
jq '.content_scripts=([.content_scripts[]|{matches,js:["mute.js"],run_at:"document_start",all_frames:true,world:"MAIN"}]+[.content_scripts[]|select(.world!="MAIN")|{matches,js:["mute-iso.js"],run_at:"document_start",all_frames:true}]+.content_scripts)' "$to/manifest.json" > "$to/m.tmp" && mv "$to/m.tmp" "$to/manifest.json"
if [ -n "${REPLIK_FINGER:-}" ]; then
  find "$to" \( -name '*.css' -o -name '*.js' \) -print0 | xargs -0 /usr/bin/sed -i '' -E 's/\((any-)?pointer: ?coarse\)/(min-width: 1px)/g; s/\((any-)?hover: ?hover\)/(max-width: 1px)/g; s/\((any-)?hover: ?none\)/(min-width: 1px)/g; s/any-hover: hover/max-width: 1px/g'
  { echo "try { Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5, configurable: true }); } catch {}"; cat "$to/lib/core.js"; } > "$to/lib/core.tmp" && mv "$to/lib/core.tmp" "$to/lib/core.js"
fi
printf '%s\n' "$to"
