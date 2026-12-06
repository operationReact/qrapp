#!/usr/bin/env bash
# Ephemeral macOS runner only. Do not print signing material.
set -euo pipefail
umask 077
: "${APPLE_TEAM_ID:?Configure ios-release environment variable}" "${IOS_CERTIFICATE_P12_BASE64:?}" "${IOS_CERTIFICATE_PASSWORD:?}" "${IOS_PROFILE_BASE64:?}" "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}" "${ASC_PRIVATE_KEY_BASE64:?}" "${RELEASE_VERSION:?}" "${IOS_BUILD:?}"
[[ "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]
tmp="$(mktemp -d)"
keychain="$tmp/release.keychain-db"
profile_path=""
cleanup() {
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  if [ -n "$profile_path" ]; then rm -f "$profile_path"; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
printf '%s' "$IOS_CERTIFICATE_P12_BASE64" | base64 -D > "$tmp/cert.p12"
printf '%s' "$IOS_PROFILE_BASE64" | base64 -D > "$tmp/profile.mobileprovision"
printf '%s' "$ASC_PRIVATE_KEY_BASE64" | base64 -D > "$tmp/AuthKey.p8"
unset IOS_CERTIFICATE_P12_BASE64 IOS_PROFILE_BASE64 ASC_PRIVATE_KEY_BASE64
security cms -D -i "$tmp/profile.mobileprovision" > "$tmp/profile.plist"
python3 - "$tmp/profile.plist" "$APPLE_TEAM_ID" <<'PY'
import plistlib,sys,datetime
p=plistlib.load(open(sys.argv[1],"rb"))
assert sys.argv[2] in p["TeamIdentifier"], "Wrong provisioning team"
assert p["Entitlements"]["application-identifier"]==sys.argv[2]+".in.broandbro.app", "Wrong bundle ID"
assert not p.get("ProvisionedDevices") and not p.get("ProvisionsAllDevices"), "App Store profile required"
assert p["Entitlements"].get("get-task-allow") is False, "Distribution profile required"
assert p["ExpirationDate"] > datetime.datetime.utcnow(), "Expired provisioning profile"
PY
profile_uuid="$(/usr/libexec/PlistBuddy -c 'Print :UUID' "$tmp/profile.plist")"
profile_name="$(/usr/libexec/PlistBuddy -c 'Print :Name' "$tmp/profile.plist")"
[[ "$profile_uuid" =~ ^[A-Za-z0-9-]+$ ]]
mkdir -p "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
profile_path="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles/$profile_uuid.mobileprovision"
cp "$tmp/profile.mobileprovision" "$profile_path"
password="$(openssl rand -hex 32)"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$tmp/cert.p12" -P "$IOS_CERTIFICATE_PASSWORD" -A -t cert -f pkcs12 -k "$keychain"
unset IOS_CERTIFICATE_PASSWORD
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
security find-identity -v -p codesigning "$keychain" | grep -q 'Apple Distribution'
# Archive with the manually supplied distribution profile; never use a debug identity.
xcodebuild -project frontend/ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath "$tmp/App.xcarchive" DEVELOPMENT_TEAM="$APPLE_TEAM_ID" CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="Apple Distribution" PROVISIONING_PROFILE_SPECIFIER="$profile_name" MARKETING_VERSION="$RELEASE_VERSION" CURRENT_PROJECT_VERSION="$IOS_BUILD" archive
app="$tmp/App.xcarchive/Products/Applications/App.app"
test -d "$app"
codesign --verify --deep --strict "$app"
cmp frontend/ios/App/App/public/index.html "$app/public/index.html"
python3 - "$tmp/export.plist" "$APPLE_TEAM_ID" "$profile_name" <<'PY'
import plistlib,sys
with open(sys.argv[1],"wb") as f:
    plistlib.dump({"method":"app-store-connect","destination":"upload","teamID":sys.argv[2],"signingStyle":"manual","signingCertificate":"Apple Distribution","provisioningProfiles":{"in.broandbro.app":sys.argv[3]},"manageAppVersionAndBuildNumber":False},f)
PY
xcodebuild -exportArchive -archivePath "$tmp/App.xcarchive" -exportPath "$tmp/export" -exportOptionsPlist "$tmp/export.plist" -authenticationKeyPath "$tmp/AuthKey.p8" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"
echo "App Store Connect upload command succeeded for $RELEASE_VERSION ($IOS_BUILD). Apple processing and tester access remain separate." >> "$GITHUB_STEP_SUMMARY"
