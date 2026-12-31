#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
unset STUDIO_BUNDLE
bash build.sh
v=$(node -p 'require("./package.json").version')
stage=$(mktemp -d "$PWD/.build/release.XXXXXX")
trap 'rm -rf "$stage"' EXIT
mac="DouyinLocalReply-${v}-macOS-Universal"
win="DouyinLocalReply-${v}-Windows"
for n in "$mac" "$win";do
 mkdir -p "$stage/$n/scripts"
 cp README.md "$stage/$n/"
 cp -R docs "$stage/$n/"
done
cp Install.command "$stage/$mac/"
cp scripts/setup.cjs "$stage/$mac/scripts/"
ditto --norsrc --noextattr dist/DouyinLocalReply.app "$stage/$mac/DouyinLocalReply.app"
codesign --verify --all-architectures --deep --strict "$stage/$mac/DouyinLocalReply.app"
cp Start.cmd package.json package-lock.json "$stage/$win/"
cp scripts/windows.cjs "$stage/$win/scripts/"
mkdir -p "$stage/$win/src/ui" "$stage/$win/node_modules"
cp src/*.cjs "$stage/$win/src/"
cp src/ui/* "$stage/$win/src/ui/"
ditto --norsrc --noextattr node_modules/playwright-core "$stage/$win/node_modules/playwright-core"
for n in "$mac" "$win"; do
 (cd "$stage" && /usr/bin/zip -Xqr "$n.zip" "$n" -x '*/.DS_Store' '*/._*')
 mv "$stage/$n.zip" dist/
done
(cd dist && shasum -a 256 "$mac.zip" "$win.zip" >SHA256SUMS.txt && shasum -a 256 -c SHA256SUMS.txt)
