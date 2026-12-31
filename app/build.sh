#!/bin/bash
# Builds Replik.app (window + Safari extension) with the Command Line Tools alone and puts it into ~/Applications.
#   app/build.sh [folder]      another target folder
# Signs with the first "Apple Development" certificate of the keychain. Without one the signature is ad hoc, and Safari
# runs the extension only while Settings > Developer > "Allow unsigned extensions" is on.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(dirname "$here"); to=${1:-$HOME/Applications}
register=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
tmp=$(mktemp -d); app=$tmp/Replik.app; ext=$app/Contents/PlugIns/Replik-Safari.appex; swapped=0
cleanup() {
  if [ "$swapped" = 1 ]; then
    rm -rf "$to/Replik.app"
    if [ -e "$tmp/legacy.app" ]; then
      mv "$tmp/legacy.app" "$to/Zeile.app"
      "$register" -f "$to/Zeile.app" 2>/dev/null || true
      [ -e "$tmp/old.app" ] || pluginkit -a "$to/Zeile.app/Contents/PlugIns/Zeile-Safari.appex" 2>/dev/null || true
    fi
    if [ -e "$tmp/old.app" ]; then
      mv "$tmp/old.app" "$to/Replik.app"
      "$register" -f "$to/Replik.app" 2>/dev/null || true
      pluginkit -a "$to/Replik.app/Contents/PlugIns/Replik-Safari.appex" 2>/dev/null || true
    fi
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
version=$(plutil -extract version raw "$root/extension/manifest.json"); build=$(date +%Y%m%d%H%M)
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$ext/Contents/MacOS" "$ext/Contents/Resources" "$to"

swift() { swiftc -O -swift-version 5 -parse-as-library -target "$(uname -m)-apple-macos26.0" "$@"; }
swift -module-name Replik "$here/Host.swift" "$here/Native.swift" -o "$app/Contents/MacOS/Replik" & one=$!
swift -module-name ReplikSafari -application-extension -Xlinker -e -Xlinker _NSExtensionMain "$here/Handler.swift" "$here/Native.swift" -o "$ext/Contents/MacOS/Replik-Safari" & two=$!
wait $one; wait $two

cp "$here/Zeile.plist" "$app/Contents/Info.plist"; cp "$here/Extension.plist" "$ext/Contents/Info.plist"
for p in "$app" "$ext"; do plutil -replace CFBundleShortVersionString -string "$version" "$p/Contents/Info.plist"; plutil -replace CFBundleVersion -string "$build" "$p/Contents/Info.plist"; done
cp "$here/Replik.icns" "$app/Contents/Resources/"
rsync -a --exclude .DS_Store "$root/extension/" "$ext/Contents/Resources/"

id=$(security find-identity -v -p codesigning | sed -n 's/.*"\(Apple Development: [^"]*\)".*/\1/p' | head -1)
for p in "$ext" "$app"; do codesign --force --sign "${id:--}" --entitlements "$here/Sandbox.entitlements" "$p"; done
codesign --verify --deep --strict "$app"

if [ -e "$to/Zeile.app" ]; then
  pluginkit -r "$to/Zeile.app/Contents/PlugIns/Zeile-Safari.appex" 2>/dev/null || true
  "$register" -u "$to/Zeile.app" || true
  mv "$to/Zeile.app" "$tmp/legacy.app"
  swapped=1
fi
if [ -e "$to/Replik.app" ]; then
  pluginkit -r "$to/Replik.app/Contents/PlugIns/Replik-Safari.appex" 2>/dev/null || true
  "$register" -u "$to/Replik.app" || true
  mv "$to/Replik.app" "$tmp/old.app"
  swapped=1
fi
mv "$app" "$to/Replik.app"; "$register" -f "$to/Replik.app"
# Without this macOS drops the extension from its list when the app is replaced, and Safari quietly runs nothing at all.
pluginkit -a "$to/Replik.app/Contents/PlugIns/Replik-Safari.appex"
list=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  sleep .5
  list=$(pluginkit -m -A -v -i local.zeile.Zeile.Extension)
  if grep -F "($version)" <<<"$list" | grep -qF "Replik.app"; then break; fi
done
if ! grep -F "($version)" <<<"$list" | grep -qF "Replik.app"; then
  echo "macOS does not list the Replik extension" >&2
  exit 1
fi
swapped=0
echo "$to/Replik.app $version ($build), signed: ${id:-ad hoc}, in Safari: $("$to/Replik.app/Contents/MacOS/Replik" --state)"
