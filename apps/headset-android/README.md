# FIELDLINE RealWear client

Native Kotlin headset surface for Phase 3. It pins LiveKit Android 2.28.0, uses WearHF broadcast commands, stores the long-lived device credential with Android encrypted preferences, holds access tokens only in memory, and accepts control packets only on the LiveKit `control` topic.

The app deliberately renders no touch controls or animation. Deep bay is the only background; command text is 28sp, body text is at least 22sp, and the custody line is persistent.

Set `BuildConfig.API_ORIGIN` for the deployment and pass the customer workspace at build time with `-PfieldlineWorkspace=<organization-slug>`. The local default is `northstar`. Device identifiers are derived at runtime from `Settings.Secure.ANDROID_ID` and shown on the pairing screen; if Android does not expose an ID, the app creates and persists a non-secret fallback identifier.

For example, with a Gradle wrapper and Android SDK available:

```bash
./gradlew :app:assembleDebug -PfieldlineWorkspace=northstar
```

This workspace currently includes neither a Gradle wrapper nor an Android SDK/Gradle installation, so the APK is not built here. The TypeScript conformance suites under `apps/api/src/device-gateway` provide source-level regression checks only; they do not prove Kotlin compilation or physical RealWear behavior.
