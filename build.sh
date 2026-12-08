#!/bin/sh
# Builds both browsers from the same source files:
#   dist/lovely-bubbly-<version>.xpi   Firefox / Firefox for Android (unsigned)
#   dist/brave/                                 Brave / Chrome: "Load unpacked" this folder
#   dist/lovely-bubbly-<version>-chromium.zip   the same, zipped for the Chrome Web Store
set -eu

cd "$(dirname "$0")"
VERSION=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
SHARED="question.js background.js content.js content.css popup.html popup.js popup.css icons/icon.svg icons/icon-48.png icons/icon-128.png"
mkdir -p dist

XPI="dist/lovely-bubbly-$VERSION.xpi"
rm -f "$XPI"
zip -X -q "$XPI" manifest.json $SHARED
printf 'Built %s\n' "$(pwd)/$XPI"

rm -rf dist/brave
mkdir -p dist/brave/icons
for file in $SHARED; do cp "$file" "dist/brave/$file"; done
cp chromium/background-sw.js dist/brave/
python3 - "$VERSION" <<'PY'
import json, sys
manifest = json.load(open("chromium/manifest.json"))
manifest["version"] = sys.argv[1]
json.dump(manifest, open("dist/brave/manifest.json", "w"), indent=2)
PY
ZIP="dist/lovely-bubbly-$VERSION-chromium.zip"
rm -f "$ZIP"
(cd dist/brave && zip -X -q -r "../$(basename "$ZIP")" .)
printf 'Built %s and %s\n' "$(pwd)/dist/brave" "$(pwd)/$ZIP"
