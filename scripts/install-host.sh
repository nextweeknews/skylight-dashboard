#!/bin/bash
# Installs the host app over USB and lets it update itself from then on (see scripts/publish-host.sh). It records the
# host as its own installer, which lets Android apply its later updates without a tap on the display, and allows it to
# install packages. Needed once, or to recover if an over-the-internet update can't be applied.
set -euo pipefail
cd "$(dirname "$0")/.."
apk="${1:-lakeview-board-host.apk}"
app=household.skylight.board
adb=$(command -v adb || echo /opt/homebrew/bin/adb)
if [ "$("$adb" -d shell getprop ro.product.model | tr -d '\r')" != rk3562_15_inch ]; then
  echo "Connect the authorized Skylight over USB." >&2; exit 1
fi
# Android only accepts an existing package as an installer of record, so a first install goes in plainly first.
"$adb" -d shell pm path "$app" >/dev/null 2>&1 || "$adb" -d install --no-incremental "$apk"
"$adb" -d install --no-incremental -r -i "$app" "$apk"
"$adb" -d shell appops set "$app" REQUEST_INSTALL_PACKAGES allow
"$adb" -d shell dumpsys package "$app" | grep -E 'installerPackageName|versionName' | sort -u || true
"$adb" -d shell dumpsys package "$app" | grep -m1 'installerPackageName' | grep -q "=$app" \
  && echo "Installed. Later host releases install themselves." \
  || echo "Installed, but Android didn't record the host as its own installer: updates will ask for a tap on the display."
