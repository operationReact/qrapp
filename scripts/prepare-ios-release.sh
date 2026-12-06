#!/usr/bin/env bash
# Only run on a clean CI checkout; never replace a developer's native project.
set -euo pipefail
: "${SOURCE_SHA:?}" "${RELEASE_VERSION:?}" "${IOS_BUILD:?}"
test ! -e frontend/ios || { echo "Refusing to overwrite an existing iOS project"; exit 1; }
test "$(git rev-parse HEAD)" = "$SOURCE_SHA"
jq -e --arg sha "$SOURCE_SHA" '.source_sha == $sha and .api_url == "https://migrate-prod-api.broandbro.in"' release/release.json
expected="$(jq -r .bundle_sha256 release/release.json)"
printf '%s  %s\n' "$expected" release/web-bundle.tar.gz | shasum -a 256 -c -
cd frontend
npm ci --no-audit --no-fund
npm run ios:preflight
mkdir -p dist
tar -C dist -xzf ../release/web-bundle.tar.gz
npx cap add ios
npx cap sync ios
npm run ios:configure
plist=ios/App/App/Info.plist
plutil -lint "$plist"
/usr/libexec/PlistBuddy -c "Add :BroBroSourceRevision string $SOURCE_SHA" "$plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $RELEASE_VERSION" "$plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $IOS_BUILD" "$plist"
plutil -lint "$plist"
cmp dist/index.html ios/App/App/public/index.html
# Assert every deployed web file is copied byte-for-byte into the native bundle.
python3 - <<'PY'
from pathlib import Path
from hashlib import sha256
web=Path("dist")
native=Path("ios/App/App/public")
for file in web.rglob("*"):
    if file.is_file():
        dest=native / file.relative_to(web)
        assert dest.is_file() and sha256(file.read_bytes()).digest()==sha256(dest.read_bytes()).digest(), f"Bundle mismatch: {file}"
PY
xcodebuild -version
test "$(xcodebuild -version | awk '/Xcode/{split($2,v,"."); print v[1]}')" -ge 26
xcodebuild -resolvePackageDependencies -project ios/App/App.xcodeproj -scheme App
