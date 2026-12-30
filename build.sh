#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$PWD"
BUILD="$ROOT/.build"
APP="${STUDIO_BUNDLE:-$ROOT/dist/DouyinLocalReply.app}"
mkdir -p "$BUILD/Assistant.iconset" "$APP/Contents/MacOS" "$APP/Contents/Resources/ui"
if [ ! -e "$BUILD/DouyinLocalReply" ] || [ src/App.swift -nt "$BUILD/DouyinLocalReply" ]; then
 swiftc -debug-prefix-map "$ROOT"=. -O -swift-version 5 -framework AppKit -framework WebKit -framework AVFoundation src/App.swift -o "$BUILD/DouyinLocalReply"
fi
if [ ! -e "$BUILD/Assistant.icns" ] || [ src/Icon.swift -nt "$BUILD/Assistant.icns" ]; then
 swiftc -debug-prefix-map "$ROOT"=. src/Icon.swift -o "$BUILD/icon"
 "$BUILD/icon" "$BUILD/Assistant.iconset"
 iconutil --convert icns "$BUILD/Assistant.iconset" -o "$BUILD/Assistant.icns"
fi
cp "$BUILD/DouyinLocalReply" "$APP/Contents/MacOS/"
cp src/Info.plist "$APP/Contents/"
cp "$BUILD/Assistant.icns" src/*.cjs "$APP/Contents/Resources/"
cp src/ui/* "$APP/Contents/Resources/ui/"
mkdir -p "$APP/Contents/Resources/node_modules"
rsync -a node_modules/playwright-core "$APP/Contents/Resources/node_modules/"
plutil -lint "$APP/Contents/Info.plist"
codesign --force --sign - --identifier local.douyin-local-reply "$APP"
codesign --verify --strict --deep "$APP"
du -sh "$APP"
