#!/bin/bash
# Bygger Fokus.app og Fokus.dmg. Kjøres på en Mac (GitHub Actions bruker macos-latest).
#   mac/build.sh <versjon>
set -euo pipefail
VERSION="${1:-0.0.0}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/ferdig-mac"
APP="$OUT/Fokus.app"
rm -rf "$OUT"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

echo "== Vakten (.NET) for Apple Silicon og Intel"
for RID in osx-arm64 osx-x64; do
  dotnet publish "$ROOT/src/Fokus.Daemon/Fokus.Daemon.csproj" -c Release -r "$RID" --self-contained true \
    -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true \
    -p:DebugType=none -p:Version="$VERSION" -o "$OUT/vakt-$RID"
  ARCH="${RID#osx-}"
  cp "$OUT/vakt-$RID/fokus-vakt" "$APP/Contents/Resources/vakt-$ARCH"
done

echo "== Appen (Swift), universal"
for A in arm64 x86_64; do
  swiftc -O -target "$A-apple-macos12" "$ROOT/mac/Fokus/main.swift" -o "$OUT/Fokus-$A" \
    -framework Cocoa -framework WebKit -framework UserNotifications
done
lipo -create "$OUT/Fokus-arm64" "$OUT/Fokus-x86_64" -output "$APP/Contents/MacOS/Fokus"

echo "== Ressurser"
sed "s/__VERSION__/$VERSION/g" "$ROOT/mac/Info.plist" > "$APP/Contents/Info.plist"
cp "$ROOT/mac/install.sh" "$ROOT/mac/uninstall.sh" "$APP/Contents/Resources/"
ICONSET="$OUT/AppIcon.iconset"; mkdir -p "$ICONSET"
for S in 16 32 128 256 512; do
  sips -z $S $S "$ROOT/mac/AppIcon.png" --out "$ICONSET/icon_${S}x${S}.png" >/dev/null
  sips -z $((S*2)) $((S*2)) "$ROOT/mac/AppIcon.png" --out "$ICONSET/icon_${S}x${S}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

echo "== Signerer (ad hoc – appen er ikke notarisert hos Apple)"
codesign --force -s - "$APP/Contents/Resources/vakt-arm64" "$APP/Contents/Resources/vakt-x64"
codesign --force --deep -s - "$APP"

echo "== DMG"
STAGE="$OUT/dmg"; mkdir -p "$STAGE"; cp -R "$APP" "$STAGE/"
tiffutil -cathidpicheck "$ROOT/mac/dmg-bakgrunn.png" "$ROOT/mac/dmg-bakgrunn@2x.png" -out "$OUT/bakgrunn.tiff" >/dev/null
DMG="$OUT/Fokus.dmg"
if create-dmg --volname "Fokus" --volicon "$APP/Contents/Resources/AppIcon.icns" \
     --background "$OUT/bakgrunn.tiff" --window-pos 200 140 --window-size 660 420 \
     --icon-size 112 --text-size 13 --icon "Fokus.app" 170 205 --hide-extension "Fokus.app" \
     --app-drop-link 490 205 --no-internet-enable "$DMG" "$STAGE"; then
  echo "DMG med bakgrunn laget"
else
  echo "create-dmg feilet – lager enkel DMG"
  rm -f "$DMG"; ln -s /Applications "$STAGE/Programmer"
  hdiutil create -volname "Fokus" -srcfolder "$STAGE" -ov -format UDZO "$DMG"
fi
ls -la "$OUT"
