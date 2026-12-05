#!/bin/bash
# Fjerner Fokus-vakten (kjøres som root av Fokus.app).
#   uninstall.sh behold|slett
set -uo pipefail
DIR="/Library/Application Support/Fokus"
BIN="$DIR/bin/fokus-vakt"
PLIST="/Library/LaunchDaemons/no.fokus.vakt.plist"

if [ -x "$BIN" ]; then
  if ! MSG="$("$BIN" --kan-avinstallere)"; then
    echo "$MSG" >&2
    exit 3
  fi
fi

launchctl bootout system/no.fokus.vakt 2>/dev/null || true
rm -f "$PLIST"
[ -x "$BIN" ] && "$BIN" --rens || true
rm -rf "$DIR/bin" "$DIR/Nettleserutvidelse"
if [ "${1:-behold}" = "slett" ]; then rm -rf "$DIR"; fi
echo "ok"
