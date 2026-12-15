# MARS Android App

Thin Kotlin + Jetpack Compose + WebView shell for connecting to a running MARS server over LAN HTTP, Tailscale, or HTTPS.

## What it adds over a mobile browser
- Connects directly to LAN HTTP servers (no HTTPS / PWA requirement).
- Intercepts Android hardware volume buttons while reading (linked to MARS's `Volume buttons` reader setting) without showing the system volume overlay.
- Enables immersive fullscreen and Keep Screen On automatically while the reader is open.
- Saves multiple server profiles (e.g., Home LAN and remote URL) with optional startup auto-fallback.
- 3-finger long press anywhere opens the server switcher even on older MARS servers.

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
