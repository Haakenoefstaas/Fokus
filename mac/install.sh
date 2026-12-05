#!/bin/bash
# Installerer Fokus-vakten som en launchd-tjeneste (kjøres som root av Fokus.app).
#   install.sh <Resources-mappe i Fokus.app> <versjon>
set -euo pipefail
SRC="$1"
VERSION="$2"
DIR="/Library/Application Support/Fokus"
BIN="$DIR/bin/fokus-vakt"
PLIST="/Library/LaunchDaemons/no.fokus.vakt.plist"

if [ "$(uname -m)" = "arm64" ]; then ARCH=arm64; else ARCH=x64; fi

launchctl bootout system/no.fokus.vakt 2>/dev/null || true
sleep 1

mkdir -p "$DIR/bin"
cp -f "$SRC/vakt-$ARCH" "$BIN"
chown -R root:wheel "$DIR/bin"
chmod 755 "$DIR" "$DIR/bin" "$BIN"
xattr -c "$BIN" 2>/dev/null || true
echo "$VERSION" > "$DIR/bin/version"

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>no.fokus.vakt</string>
  <key>ProgramArguments</key><array><string>$BIN</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardErrorPath</key><string>$DIR/vakt-feil.log</string>
</dict>
</plist>
PLIST
chown root:wheel "$PLIST"
chmod 644 "$PLIST"

launchctl bootstrap system "$PLIST"
echo "ok"
