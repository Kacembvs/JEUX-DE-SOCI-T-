plugins { id("com.android.application") }

android {
    namespace = "com.kolonn.game"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.kolonn.game"
        minSdk = 26
        targetSdk = 35
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0"
    }
    // Le jeu est partagé avec l'iPhone : il est lu directement dans le dossier web/ du dépôt.
    sourceSets["main"].assets.srcDir("../../web")
    signingConfigs {
        getByName("debug") {
            storeFile = file("debug.keystore"); storePassword = "android"
            keyAlias = "androiddebugkey"; keyPassword = "android"
        }
    }
    buildTypes { debug { isDebuggable = false } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
