plugins {
    id("com.android.application")
}

// Public source build: intentionally unsigned. Release signing is done
// privately by the owner and no signing material lives in this repository.
android {
    namespace = "com.crownfall.stronghold"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "com.crownfall.stronghold"
        minSdk = 23
        targetSdk = 36
        versionCode = 233
        versionName = "2.14.0"
        manifestPlaceholders["appLabel"] = "CROWNFALL: Stronghold"
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
