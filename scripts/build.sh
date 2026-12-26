#!/usr/bin/env bash
# Builds the extension package that gets uploaded to the Chrome Web Store.
# Output: dist/meet-emoji-plus-<version>.zip (only the files the extension needs at runtime).
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION=$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')
OUT_DIR=dist
ZIP="$OUT_DIR/meet-emoji-plus-$VERSION.zip"

FILES=(manifest.json background.js content.js reactions-main.js present.js present-main.js media-tab.js emoji-data.js icons)

# Every file the manifest references must be in the package, and store limits must hold.
python3 - <<'EOF'
import json, os, sys
m = json.load(open("manifest.json"))
refs = list(m.get("icons", {}).values())
for cs in m.get("content_scripts", []):
    refs += cs.get("js", []) + cs.get("css", [])
refs += [m["background"]["service_worker"], "media-tab.js"]  # media-tab.js is loaded by background.js
missing = [r for r in refs if not os.path.isfile(r)]
if missing:
    sys.exit(f"manifest.json references missing files: {missing}")
# Chrome Web Store limits (the upload is rejected otherwise)
if len(m.get("name", "")) > 75:
    sys.exit(f"manifest name is {len(m['name'])} characters; the store allows 75")
if len(m.get("description", "")) > 132:
    sys.exit(f"manifest description is {len(m['description'])} characters; the store allows 132")
EOF

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"
zip -qr -X "$ZIP" "${FILES[@]}" -x '*.DS_Store'

echo "version=$VERSION"
echo "zip=$ZIP"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  echo "version=$VERSION" >> "$GITHUB_OUTPUT"
  echo "zip=$ZIP" >> "$GITHUB_OUTPUT"
fi
