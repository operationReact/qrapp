# Production mobile release pipeline

## Architecture

- Web: existing prod-gated AWS deployment; all frontend paths now trigger it. Only after the exact public index and entry assets are verified, the workflow publishes the identical web bundle plus SHA-256 provenance.
- iOS: Capacitor remains a local bundled frontend; no server.url or live-update bypass. The mobile workflow pins the exact successful web deployment SHA, reuses its bundle and checks all copied assets. A macOS runner generates the project, checks plist syntax and builds the Release device target unsigned.
- Android: existing Trusted Web Activity continues loading the live production site. The pipeline produces a debug QA APK; this is not a Google Play release or a signed production APK.
- After mobile validation, optional protected iOS signing and App Store Connect upload. No automatic public App Store submission or release.

## How to run

A successful Frontend Deploy-Prod run on main triggers Production Mobile Release. For retry or explicit upload, dispatch Production Mobile Release on main and supply the successful web run ID (must contain verified-production-web-bundle, retained 14 days). Stale web bundles are rejected if public index differs. The exact source SHA, original web run and build numbers appear in the workflow report. Version defaults to 1.0; set repository variable MOBILE_RELEASE_VERSION to change it. iOS build number is 1000 + run number, followed by the run attempt, avoiding already uploaded 1.0 (1). Android version code derives from the same run. Confirm the numbers against existing store history before enabling signed uploads.

## One-time Apple setup (owner)

Create a GitHub environment named ios-release with main-only deployments and required reviewers if supported. Do not enable IOS_AUTO_UPLOAD until this environment and signing checks are configured and an internal TestFlight release is tested.

Environment variable: APPLE_TEAM_ID (10-character organization team ID).
Environment secrets:
- IOS_CERTIFICATE_P12_BASE64: Apple Distribution certificate exported from Keychain Access as password-protected .p12 INCLUDING private key, base64-encoded.
- IOS_CERTIFICATE_PASSWORD: .p12 export password.
- IOS_PROFILE_BASE64: App Store Connect distribution provisioning profile matching in.broandbro.app and certificate, base64-encoded.
- ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY_BASE64: authorized App Store Connect team API key details; private .p8 file base64-encoded. Use least privilege sufficient to upload builds.

Use macOS `base64 -i path/to/file | pbcopy` locally and paste directly into GitHub environment secrets. Never paste keys or passwords into chat, commit them, or upload them as artifacts. Sign on ephemeral GitHub macOS runner and clean temporary keychain/files.

First use manual upload_ios=true after validating candidate and configuring secrets. After a successful upload and real-device QA, repository variable IOS_AUTO_UPLOAD=true enables automatic upload after a verified web release. Keep public publication manual.

## Remaining release gates

- Check iOS App Store icon/branding, capabilities (including Sign in with Apple if used), entitlements, Universal Links, deployment target and real device behavior. Generated native project does not inherit local Xcode-only changes. Do not enable upload until native settings are reproducibly captured and tested.
- Confirm live backend accepts the Capacitor origin capacitor://localhost, including authenticated CORS, native OAuth redirects, payment callbacks and account deletion on a real iPhone. Do not broaden CORS indiscriminately. Current backend origin configuration is managed separately.
- Current web deploy uses the verified AWS migration API URL (migrate-prod-api.broandbro.in), while older iOS builds may use api.broandbro.in. This pipeline intentionally matches the verified web bundle; future endpoint cutover needs coordinated workflow changes.
- Signed Android AAB/APK and Play Console publishing remain separate; do not publish debug artifacts.
- App Store Connect processing, export compliance, TestFlight group assignment and App Review remain external checks. Failed or skipped upload is not a release.
