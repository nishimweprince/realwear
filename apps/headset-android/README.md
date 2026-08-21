# FIELDLINE RealWear client

Native Kotlin headset surface for Phase 3. It pins LiveKit Android 2.28.0, uses WearHF broadcast commands, stores the long-lived device credential with Android encrypted preferences, holds access tokens only in memory, and accepts control packets only on the LiveKit `control` topic.

The app deliberately renders no touch controls or animation. Deep bay is the only background; command text is 28sp, body text is at least 22sp, and the custody line is persistent.

Set `BuildConfig.API_ORIGIN`, `WORKSPACE`, and `DEVICE_IDENTIFIER` for the managed fleet before building. This workspace does not include an Android SDK or Gradle installation, so the APK is not built here. The matching TypeScript conformance suite in `apps/api/src/device-gateway/device-control-validator.spec.ts` exercises grant id, action-set, sequence, clamping, unsupported-hardware, and revocation behavior.
