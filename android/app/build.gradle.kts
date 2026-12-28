plugins {
    id("com.android.application")
}

android {
    namespace = "com.crownfall.stronghold"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "com.crownfall.stronghold"
        minSdk = 23
        targetSdk = 36
        versionCode = 234
        versionName = "2.15.0"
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
