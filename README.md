# Grime & Gleam 3D — Google Play Store Edition (F7 Developer)

A tactile 3D antique power-washing and relic restoration workshop built with **Three.js + TypeScript + Vite + Capacitor Android**, crafted to **F7 Developer** Google Play standards.

## Key Features
- **Real-Time 3D Multi-Layer Grime, Rust, Foam & Wet Clearcoat Shader**: `MeshPhysicalMaterial` dual-layer wet clearcoat contrasting against matte 3D-relief mud & rust across 8 multi-part sculpted antiques in 3 workshop tiers (*Courtyard*, *Maritime Salvage*, *Royal Museum*).
- **Anti-Aliased Studio Rendering**: Hardware 4x WebGL2 MSAA + `UnrealBloomPass` + Filmic Vignette + `FXAAShader`, with High & Battery Saver quality presets.
- **Dual Sequential Splash Screens**:
  1. *Grime & Gleam 3D* game splash screen
  2. Official *F7 Developer* silent brand ident (`public/brand/f7_splash_*.mp4`)
- **F7 Developer Standard Suite**:
  - Default **English** & **Light Mode** (*Sunlit Courtyard*) with **Theme Settings** (*Evening Forge Dark*)
  - Compact 3-slide visual **Onboarding** (justified copy, zero scrolling)
  - **Daily Rewards** (7-day streak calendar + optional 2x rewarded boost)
  - **Offline Rewards** (passive Workshop Showcase Donations while away + optional 2x rewarded boost)
  - **Achievements** (8 claimable milestone trophies)
  - **Settings**, **About**, **Rate on Play Store**, and **Share**
  - **AdMob** (Adaptive Banner positioned safely above native Android navigation bar without covering gameplay, natural-break Interstitial, opt-in Rewarded)
  - **Remove Ads In-App Purchase (USD 4.99)** + **Restore Purchases** (`com.f7developer.grimegleam3d.remove_ads`)
  - **Pure Non-Musical Realistic Foley Audio** (pressurized water spray, foam fizz, rotary jet, landing thuds, water drips, outdoor breeze).

## Local Development & Android Build
```bash
npm install
npm run dev          # Local web preview on http://localhost:5174
npm run cap:sync     # Build web bundle and sync to Android project
```

### Building APK & AAB
```bash
cd android
./gradlew assembleDebug    # -> android/app/build/outputs/apk/debug/app-debug.apk
./gradlew bundleRelease    # -> android/app/build/outputs/bundle/release/app-release.aab
```

> Before publishing to Google Play Console, replace the official Google AdMob test IDs in `src/mobile/PlayStoreConfig.ts` and `android/app/src/main/AndroidManifest.xml` with your live AdMob App ID & Ad Unit IDs, and sign the release AAB with your F7 Developer Play Upload Keystore.
