plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val fieldlineWorkspace = providers.gradleProperty("fieldlineWorkspace").orElse("northstar")

android {
    namespace = "com.fieldline.headset"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.fieldline.headset"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "API_ORIGIN", "\"https://fieldline.example/api/v1\"")
        buildConfigField("String", "WORKSPACE", "\"${fieldlineWorkspace.get()}\"")
    }
    buildFeatures { buildConfig = true }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.9.1")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.1")
    implementation("io.livekit:livekit-android:2.28.0")
}
