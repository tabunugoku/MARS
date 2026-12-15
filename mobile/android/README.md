# MARS Android App

Thin Kotlin + Jetpack Compose + WebView shell for connecting to a running MARS server over LAN HTTP, Tailscale, or HTTPS.

## What it adds over a mobile browser
- Connects directly to LAN HTTP servers (no HTTPS / PWA requirement).
- Intercepts Android hardware volume buttons while reading (linked to MARS's `Volume buttons` reader setting) without showing the system volume overlay.
- Enables immersive fullscreen and Keep Screen On automatically while the reader is open.
- Saves multiple server profiles (e.g., Home LAN and remote URL) with optional startup auto-fallback.
- Stationary 3-finger long press anywhere opens the server switcher even on older MARS servers.

## Build locally
Requires JDK 17, Gradle 8.11.1 (matching `gradle/wrapper/gradle-wrapper.properties`), and Android SDK (API 35):

```bash
cd mobile/android
gradle testDebugUnitTest assembleDebug
```

For a signed release APK, set `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`, then run:

```bash
gradle assembleRelease -PmarsVersionName=1.0.3 -PmarsVersionCode=10003
```

## Automated GitHub Release APK signing

When a `v*` tag is pushed, `.github/workflows/release.yml` automatically builds and attaches `mars-vX.Y.Z.apk` and `mars-vX.Y.Z.apk.sha256` to the GitHub Release if these four repository secrets are configured:

1. Generate a persistent signing keystore once (keep a secure offline backup — losing it breaks in-place updates):
   ```bash
   keytool -genkeypair -v \
     -keystore mars-release.jks \
     -storetype PKCS12 \
     -keyalg RSA -keysize 4096 -validity 10000 \
     -alias mars
   ```
2. Base64-encode the keystore:
   - PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("mars-release.jks")) | Set-Clipboard`
   - macOS / Linux: `base64 -w 0 mars-release.jks`
3. Add the 4 secrets in **Settings → Secrets and variables → Actions**:
   - `ANDROID_KEYSTORE_BASE64`: Base64 string from step 2
   - `ANDROID_KEYSTORE_PASSWORD`: keystore password
   - `ANDROID_KEY_ALIAS`: `mars`
   - `ANDROID_KEY_PASSWORD`: key password (same as keystore password for PKCS12)

## Updating with Obtainium

1. In Obtainium, add app source: `https://github.com/tabunugoku/MARS`
2. Obtainium automatically detects `mars-v*.apk` from GitHub Releases and notifies you on new releases.
