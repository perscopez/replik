#!/usr/bin/env bash
# Install for this user only. The public manifest key keeps the unpacked ID stable across checkouts.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
support="$HOME/Library/Application Support"
dir="$support/Replik/Chrome"
registry="$support/Google/Chrome/NativeMessagingHosts"
manifest="$registry/local.replik.json"
id=$(plutil -extract key raw manifest.json | base64 -D | shasum -a 256 | cut -c1-32 | tr '0-9a-f' 'a-p')
[[ "$id" =~ ^[a-p]{32}$ ]]
mkdir -p "$dir" "$registry"
tmp=$(mktemp -d "$dir/build.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
swiftc -O -swift-version 5 -parse-as-library -target "$(uname -m)-apple-macos26.0" \
  ../app/Native.swift HostBridge.swift -o "$tmp/HostBridge"
codesign --force --sign - --identifier local.replik "$tmp/HostBridge"
cat > "$tmp/host.json" <<JSON
{
  "name": "local.replik",
  "description": "Replik on-device translation, speech and language model",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$id/"]
}
JSON
plutil -insert path -string "$dir/HostBridge" "$tmp/host.json"
plutil -convert json "$tmp/host.json"
if [[ -e "$dir/HostBridge" || -e "$manifest" ]]; then
  backup=$(mktemp -d "$dir/backup.XXXXXX")
  if [[ -e "$dir/HostBridge" ]]; then cp -p "$dir/HostBridge" "$backup/"; fi
  if [[ -e "$manifest" ]]; then cp -p "$manifest" "$backup/"; fi
  echo "Backup: $backup"
fi
mv "$tmp/HostBridge" "$dir/HostBridge"
mv "$tmp/host.json" "$manifest"
echo "Replik host: $manifest ($id)"
