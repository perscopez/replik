#!/bin/bash
# Builds Replik for iPhone and iPad and puts it on every paired physical device within reach (cable, or Wi-Fi after the first time).
#   app/ios/install.sh           build, install, and start the daily renewal
#   app/ios/install.sh --renew   only where the signature runs out within 4 days; launchd calls this every 3 hours. It builds the copy
#                                kept at the last install by hand, never this folder: unfinished work stays off the phone
#   app/ios/install.sh --off     stop the renewal
# A free Apple ID signs for 7 days, a paid membership for a year. Needs: an Apple ID in Xcode's settings, Developer Mode on
# the device. Installing over the old copy keeps Replik's words and Safari's permissions.
set -euo pipefail
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}
here=$(cd "$(dirname "$0")" && pwd); root=$(dirname "$(dirname "$here")"); mode=${1:-}
keep="$HOME/Library/Application Support/Zeile iOS"; job=local.zeile.renew; agent="$HOME/Library/LaunchAgents/$job.plist"
profile_dirs=("$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles" "$HOME/Library/MobileDevice/Provisioning Profiles")
now=$(date +%s); list=""; plist=""; lock="$keep/.lock"; locked=0
say() { osascript -e 'on run a' -e 'display notification (item 1 of a) with title "Replik"' -e 'end run' "$1" >/dev/null || true; }
fail() { echo "$1" >&2; exit "${2:-1}"; }
is_int() { case "${1:-}" in ''|*[!0-9]*) return 1;; *) return 0;; esac; }
ends() {
  local raw
  raw=$(security cms -D -i "$1" 2>/dev/null | plutil -extract ExpirationDate raw -o - - 2>/dev/null || true)
  [ -n "$raw" ] || return 1
  date -j -u -f %Y-%m-%dT%H:%M:%SZ "$raw" +%s 2>/dev/null
}
cleanup() {
  [ -z "$list" ] || rm -f "$list"
  [ -z "$plist" ] || rm -f "$plist"
  [ "$locked" = 1 ] && rm -rf "$lock" || true
}
trap cleanup EXIT

case "$mode" in
  ''|--renew|--off) ;;
  -h|--help) echo "Usage: app/ios/install.sh [--renew | --off]"; exit 0 ;;
  *) fail "unknown option: $mode (use --renew, --off or no arguments)" 2 ;;
esac
[ $# -le 1 ] || fail "too many arguments (use --renew, --off or no arguments)" 2

mkdir -p "$keep/ends" "$keep/old"

if [ "$mode" = --off ]; then
  launchctl bootout "gui/$UID/$job" 2>/dev/null || true
  [ ! -e "$agent" ] || mv "$agent" "$keep/old/$job.plist.$now"
  echo "renewal is off"; exit 0
fi

# Prevent overlapping launchd/manual runs from clobbering build output or expiry stamps.
if ! mkdir "$lock" 2>/dev/null; then
  holder=$(cat "$lock/pid" 2>/dev/null || true)
  if is_int "$holder" && kill -0 "$holder" 2>/dev/null; then
    [ "$mode" = --renew ] && exit 0 || fail "another Replik iOS install is already running (pid $holder)" 4
  fi
  rm -rf "$lock"; mkdir "$lock"
fi
locked=1; printf '%s\n' "$$" > "$lock/pid"

due=()
for f in "$keep/ends"/*; do
  [ -f "$f" ] || continue
  exp=$(cat "$f" 2>/dev/null || true)
  if ! is_int "$exp" || [ $((exp - now)) -lt 345600 ]; then due+=("$(basename "$f")"); fi
done
if [ "$mode" = --renew ] && [ ${#due[@]} -eq 0 ]; then exit 0; fi

team=$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null | sed -n 's/.*teamID = "\{0,1\}\([A-Z0-9]\{10\}\).*/\1/p' | head -1 || true)
[ -n "$team" ] || team=$(security find-certificate -c "Apple Development" -p 2>/dev/null | openssl x509 -noout -subject 2>/dev/null | sed -n 's/.*OU *= *\([A-Z0-9]\{10\}\).*/\1/p' | head -1 || true)
[ -n "$team" ] || fail "no Apple ID in Xcode: Xcode > Settings > Accounts > +" 2

list=$(mktemp)
xcrun devicectl list devices --json-output "$list" >/dev/null || fail "could not list devices with devicectl" 1
found=$(jq -r '.result.devices[] | select((.hardwareProperties.platform // "") | test("^i(Pad)?OS$")) | select((.hardwareProperties.reality // "physical") == "physical") | select(.connectionProperties.pairingState == "paired" and .connectionProperties.tunnelState != "unavailable") | [.hardwareProperties.udid, .deviceProperties.name] | @tsv' "$list")
version=$(plutil -extract version raw "$root/extension/manifest.json")
done=0; bad=0

while IFS=$'\t' read -r id name; do
  [ -n "$id" ] || continue
  if [ "$mode" = --renew ]; then
    want=0
    for d in "${due[@]}"; do [ "$d" = "$id" ] && { want=1; break; }; done
    [ "$want" = 1 ] || continue
  fi
  # Xcode keeps reusing a profile until its last day. Move expiring Replik profiles aside so Xcode fetches a fresh one,
  # and restore them if the build fails (e.g., offline) so remaining days are not lost.
  moved_from=(); moved_to=()
  for dir in "${profile_dirs[@]}"; do
    [ -d "$dir" ] || continue
    for p in "$dir"/*.mobileprovision; do
      [ -f "$p" ] || continue
      if security cms -D -i "$p" 2>/dev/null | grep -q 'local\.zeile\.Zeile'; then
        pexp=$(ends "$p" || true)
        if is_int "$pexp" && [ $((pexp - now)) -lt 518400 ]; then
          dst="$keep/old/$(basename "$p").$now"
          mv "$p" "$dst"
          moved_from+=("$p"); moved_to+=("$dst")
        fi
      fi
    done
  done
  if xcodebuild -project "$here/Zeile.xcodeproj" -scheme Zeile -configuration Release -destination "id=$id" -derivedDataPath "$keep/build" \
       -allowProvisioningUpdates -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM="$team" MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$(date +%Y%m%d%H%M)" >"$keep/build.log" 2>&1 \
     && app="$keep/build/Build/Products/Release-iphoneos/Zeile.app" && [ -d "$app" ] && xcrun devicectl device install app --device "$id" "$app" >"$keep/install.log" 2>&1; then
    new_exp=$(ends "$app/embedded.mobileprovision" || true)
    if is_int "$new_exp"; then
      tmp_end="$keep/ends/.tmp.$id.$$"
      printf '%s\n' "$new_exp" > "$tmp_end" && mv "$tmp_end" "$keep/ends/$id"
      echo "$name: Replik $version, runs until $(date -r "$new_exp" '+%d.%m.%Y %H:%M')"
    else
      echo "$name: Replik $version installed (could not read profile expiry)"
    fi
    done=$((done + 1))
  else
    i=0
    while [ "$i" -lt "${#moved_from[@]}" ]; do
      [ -f "${moved_to[$i]}" ] && [ ! -e "${moved_from[$i]}" ] && mv "${moved_to[$i]}" "${moved_from[$i]}" || true
      i=$((i + 1))
    done
    bad=$((bad + 1)); echo "$name: failed"
    grep -hE 'error:|ERROR:|reason' "$keep/build.log" "$keep/install.log" 2>/dev/null | sort -u | head -5 || true
  fi
done <<<"$found"

if [ "$mode" = --renew ]; then   # a day before the end the owner has to help
  for id in "${due[@]}"; do
    exp=$(cat "$keep/ends/$id" 2>/dev/null || true)
    is_int "$exp" || continue
    left=$((exp - now))
    [ "$left" -gt 86400 ] || [ "$left" -lt -259200 ] || say "iPhone/iPad’deki Replik’in süresi doluyor. Cihazı aç ve Mac’le aynı Wi-Fi’a al ya da kabloyla bağla."
  done
  exit 0
fi
[ $((done + bad)) -gt 0 ] || fail "no paired iPhone or iPad within reach: connect it with a cable, unlock it and tap Trust" 3
[ "$done" -gt 0 ] || exit 1
if [ "$root" != "$keep/source" ]; then
  mkdir -p "$keep/source"
  rsync -a --delete "$root/app" "$root/extension" "$keep/source/"
fi
mkdir -p "$(dirname "$agent")"
plist=$(mktemp "$(dirname "$agent")/.$job.XXXXXX")
plutil -create xml1 "$plist"
plutil -insert Label -string "$job" "$plist"
plutil -insert ProgramArguments -json "$(jq -nc --arg s "$keep/source/app/ios/install.sh" '["/bin/bash", $s, "--renew"]')" "$plist"
plutil -insert StartInterval -integer 10800 "$plist"
plutil -insert ProcessType -string Background "$plist"
for k in StandardOutPath StandardErrorPath; do plutil -insert "$k" -string "$keep/renew.log" "$plist"; done
mv "$plist" "$agent"; plist=""
launchctl bootout "gui/$UID/$job" 2>/dev/null || true
launchctl bootstrap "gui/$UID" "$agent"
echo "renewal is on (every 3 hours, over Wi-Fi)"
