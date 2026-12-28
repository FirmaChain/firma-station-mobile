# React Native 0.89.1 Upgrade and iOS SwiftPM Migration Plan

> **Reviewed:** 2026-12-17  
> **Current baseline:** `react-native@0.88.1`, `react@19.3.1`, `@react-native-community/cli@20.2.0`, `Xcode 27.3`, `Node v24.22.1`, `Yarn 4.19.0`  
> **Target state:** Upgrade core to `react-native@0.89.1` and migrate iOS native dependency management from CocoaPods to Swift Package Manager (SwiftPM)

---

## Executive Summary & Strategy

Split the work into two independent tracks to isolate upgrade risk from native iOS packaging changes:

1. **Track 1 (PR 1): React Native `0.88.1` -> `0.89.1` Upgrade (Retaining CocoaPods)**
   - Existing iOS and Android entrypoints (`SceneDelegate.swift`, `MainApplication.kt`, `gradle-9.4.1`) already match the modern RN 0.89 structure, making this upgrade low-risk and immediately actionable.
   - Codebase search confirmed **0 usages** of removed RN 0.89 APIs (`blurOnSubmit`, `react-native/assets-registry`, `bridgelessEnabled`, `RCTNativeAnimatedModule`).
2. **Track 2 (PR 2-4): SwiftPM Readiness Expansion & CocoaPods -> SwiftPM Migration**
   - Native package readiness has improved significantly since the December 1 audit in [swiftpm-native-module-readiness.md](swiftpm-native-module-readiness.md).
   - Across **27** direct native packages (excluding `react-native` itself; `react-native-fs` has already been removed):
     - **10** already ship official SwiftPM support in currently installed versions (including `react-native-permissions@5.7.0` via `swiftpm.plugin.js`).
     - **5** gain official SwiftPM support immediately by upgrading to their latest npm releases.
     - **3** are straightforward source/codegen candidates for `npx react-native spm scaffold`.
     - **3** (`react-native-vision-camera`, `react-native-vision-camera-barcode-scanner`, `react-native-nitro-image`) are used **only** in [qrCodeScannerModal.tsx](../src/components/modal/qrCodeScannerModal.tsx) for QR scanning and can be **removed altogether** by switching to a lightweight QR scanner (`react-native-camera-kit@18.0.1` with zero external iOS binary dependencies, paired with the already-installed `react-native-permissions`).
     - **6** remain requiring custom SwiftPM mapping or binary/Nitro handling (Firebase x2, Notifee, FastImage, `react-native-nitro-modules`, and `react-native-quick-crypto`).

---

## Track 1: React Native 0.89.1 Upgrade (CocoaPods Retained)

Although React Native 0.89 defaults to SwiftPM for newly initialized apps, existing CocoaPods apps remain fully supported and can upgrade to `0.89.1` before switching iOS package managers.

### 1.1 `package.json` Updates

Target file: [package.json](../package.json)

| Package | Current | Target | Notes |
| --- | --- | --- | --- |
| `react-native` | `0.88.1` | `0.89.1` | Includes `0.89.1` patches (`toSorted`/`toReversed` polyfills, renderer fixes) |
| `@react-native/babel-preset` | `0.88.1` | `0.89.1` | Core sync |
| `@react-native/eslint-config` | `0.88.1` | `0.89.1` | Core sync |
| `@react-native/metro-config` | `0.88.1` | `0.89.1` | Ships Metro 0.88 |
| `@react-native/typescript-config` | `0.88.1` | `0.89.1` | Core sync |
| `@react-native/community-cli-plugin` | *(not installed)* | `0.89.1` | **Required in `devDependencies`** (RN 0.89 breaking change) |
| `@react-native-community/cli` | `20.2.0` | `21.1.2` | Matches `@react-native-community/template@0.89.1` |
| `@react-native-community/cli-platform-android` | `20.2.0` | `21.1.2` | CLI platform sync |
| `@react-native-community/cli-platform-ios` | `20.2.0` | `21.1.2` | CLI platform sync |
| `react-native-reanimated` | `4.8.0` | `4.8.1` | Patch release |
| `react-native-worklets` | `0.14.0` | `0.14.2` | Paired patch release |

*Note: `react@19.3.1`, `@types/react@19.3.3`, and `typescript@^6.0.3` already satisfy RN `0.89.1` requirements.*

### 1.2 Android Native Template Alignment

- [android/build.gradle](../android/build.gradle)
  - `targetSdkVersion`: `36` -> `37` (aligned with the RN 0.89.1 template; can stay on `36` temporarily if store testing is scheduled separately)
  - `ndkVersion`: `"27.1.12297006"` -> `"28.2.13676358"`
  - `kotlinVersion`: `"2.2.0"` -> `"2.3.21"`
- [MainActivity.kt](../android/app/src/main/java/com/firma_station_mobile/MainActivity.kt)
  - Remove the deprecated `DefaultNewArchitectureEntryPoint.fabricEnabled` import and argument:
    ```kotlin
    override fun createReactActivityDelegate(): ReactActivityDelegate =
        DefaultReactActivityDelegate(this, mainComponentName)
    ```
- Verified no changes required:
  - [gradle-wrapper.properties](../android/gradle/wrapper/gradle-wrapper.properties): already uses `gradle-9.4.1-bin.zip`
  - [android/gradle.properties](../android/gradle.properties): already sets `android.builtInKotlin=false` and `android.newDsl=false`
  - [MainApplication.kt](../android/app/src/main/java/com/firma_station_mobile/MainApplication.kt): already uses `ReactHost` + `loadReactNative(this)`

### 1.3 iOS Native Verification (CocoaPods Phase)

- [AppDelegate.swift](../ios/firma_station_mobile/AppDelegate.swift) and [SceneDelegate.swift](../ios/firma_station_mobile/SceneDelegate.swift) already use the modern `UIScene` + `RCTDefaultReactNativeFactoryDelegate` + `RCTReactNativeFactory` architecture; no changes needed.
- Run `yarn install` followed by `(cd ios && bundle exec pod install)`.
- Retain the existing `fmt` source-build workaround and deterministic `PrivacyInfo.xcprivacy` sorting in [ios/Podfile](../ios/Podfile) while CocoaPods remains active.

### 1.4 Track 1 Validation Checklist

- [ ] `yarn typecheck`, `yarn lint:check`, and `yarn test` pass
- [ ] Android Debug & Release builds succeed (`./gradlew assembleDebug assembleRelease`)
- [ ] iOS Debug & Release builds succeed (`xcodebuild`)
- [ ] Regression-test animations (Reanimated, Animated, Sortables, modal transitions) under RN 0.89's default **Shared Animation Backend**
- [ ] Smoke-test wallet creation/recovery/signing (`react-native-quick-crypto`), biometrics, QR scanning, FCM push/Notifee notifications, and WebView dApp bridge

---

## Track 2: iOS Swift Package Manager (SwiftPM) Migration

### 2.1 Native Module Compatibility Matrix (27 Direct Packages)

#### Group A — Official SwiftPM Support Already Installed (10 packages)

| Package | Installed Version | SwiftPM Mechanism | Notes |
| --- | --- | --- | --- |
| `@react-native-clipboard/clipboard` | `1.17.2` | `Package.swift` + `swiftpmConfig` | Ready |
| `react-native-bootsplash` | `7.4.0` (latest `7.4.1`) | `Package.swift` + `swiftpmConfig` | Ready |
| `react-native-gesture-handler` | `3.5.1` | `Package.swift` | Ready |
| `react-native-keychain` | `11.0.0` | `Package.swift` + `swiftpmConfig` | Ready |
| `react-native-permissions` | `5.7.0` (latest `5.7.1`) | `swiftpm.plugin.js` | Requires `ios/react-native-permissions.json` with `["Camera","FaceID","Notifications"]` |
| `react-native-quick-base64` | `3.0.3` | `Package.swift` + `swiftpmConfig` | Ready |
| `react-native-reanimated` | `4.8.0` (latest `4.8.1`) | `Package.swift` | Validate paired with Worklets |
| `react-native-safe-area-context` | `5.11.1` | `Package.swift` + `swiftpmConfig` | Ready |
| `react-native-svg` | `15.16.2` | `Package.swift` + `swiftpmConfig` | Ready |
| `react-native-worklets` | `0.14.0` (latest `0.14.2`) | `Package.swift` | Validate paired with Reanimated |

#### Group B — Official SwiftPM Available via Minor/Major Upgrade (5 packages)

| Package | Current | Target | Notes |
| --- | --- | --- | --- |
| `@react-native-async-storage/async-storage` | `3.1.1` | `3.2.1` | Adds `swiftpmConfig: "AsyncStorage"` |
| `@react-native-community/netinfo` | `12.0.1` | `12.1.2` | Adds `swiftpmConfig: "react-native-netinfo"` |
| `@sbaiahmed1/react-native-biometrics` | `0.17.1` | `1.0.0` | Adds `swiftpmConfig` (**major bump — review breaking API changes**) |
| `react-native-get-random-values` | `2.0.0` | `2.1.0` | Adds `swiftpmConfig: "RNGetRandomValues"` |
| `react-native-screens` | `4.30.1` | `4.31.0` | Adds `swiftpmConfig: "RNScreens"` |

#### Group C — Podspec-Only Packages Requiring Remediation (12 packages)

##### C-1. Direct Source/Codegen Scaffolding Candidates (3 packages)
- `jail-monkey` (`3.0.0`)
- `react-native-device-info` (`15.0.2`) — ensure `PrivacyInfo.xcprivacy` resource bundle is preserved
- `react-native-webview` (`14.0.1`) — validate dApp bridge behavior

##### C-2. External SwiftPM Dependency / Subspec Mapping Required (4 packages)
- **`@react-native-firebase/app` & `@react-native-firebase/messaging`** (`24.0.0`, latest `27.2.0`)
  - Upstream `firebase-ios-sdk` ships official SwiftPM support.
  - However, RNFB v27 uses CocoaPods' `spm_dependency` helper with `use_frameworks! :linkage => :dynamic` and does not yet expose `swiftpmConfig` for pure RN SwiftPM autolinking.
  - **Path:** Scaffold/maintain `Package.swift` wrappers mapping `FirebaseCore`, `FirebaseMessaging`, and `FirebaseCoreExtension` to `firebase-ios-sdk`, or track upstream RNFB pure SwiftPM autolinking support. (Note: upgrading to RNFB v27 also bumps Android requirements, including Firebase BoM 35.x and Kotlin Gradle Plugin >= 2.4.0.)
- **`@notifee/react-native`** (`9.1.8`)
  - Combine the active source set from `RNNotifee.podspec` and `RNNotifeeCore.podspec` into a SwiftPM package target and verify notification delegate/extension behavior.
- **`@d11/react-native-fast-image`** (`8.13.0`)
  - Map `SDWebImage` and its WebP/SVG/AVIF coders (`SDWebImageWebPCoder`, `SDWebImageSVGCoder`, `SDWebImageAVIFCoder`) to SwiftPM products.
  - *(Alternative: evaluate consolidating NFT/token image rendering onto `react-native-nitro-image` or another SwiftPM-native image component.)*

##### C-3. Primary Architectural Blockers & Decision Gates (Reduced from 5 -> 2 packages)
1. **Gate 1 (Resolved — Replace & Remove 3 packages):** `react-native-vision-camera`, `react-native-vision-camera-barcode-scanner`, and `react-native-nitro-image`
   - Codebase inspection confirmed all three are used exclusively in [qrCodeScannerModal.tsx](../src/components/modal/qrCodeScannerModal.tsx) for QR code reading (`['qr-code']`).
   - **Plan:** Remove all three packages (eliminating `GoogleMLKit/BarcodeScanning` and VisionCamera's Nitro chain) and replace with **`react-native-camera-kit@18.0.1`** (zero external iOS pods; uses native `AVFoundation` on iOS and CameraX on Android) + existing `react-native-permissions` for camera permission handling. Note that `react-native-camera-kit` does not yet ship `Package.swift`, so it requires a simple Swift + ObjC++ dual-target `Package.swift` (no external binary dependencies).
2. **Gate 2 — `react-native-quick-crypto@1.1.10` (latest `1.1.11`, OpenSSL Binary Preparation)**
   - Verified against the `1.1.11` npm tarball: still ships `QuickCrypto.podspec` only (no `Package.swift` or `swiftpmConfig`).
   - Current app usages: [keystoreV2.ts](../src/util/keystoreV2.ts) (`pbkdf2` PBKDF2-SHA256 100k iterations, `aes-256-gcm` `createCipheriv`/`createDecipheriv`, `randomBytes`), [index.js](../index.js) (`install()` for global WebCrypto polyfill used by `@cosmjs/crypto`), and [babel.config.js](../babel.config.js) / [metro.config.mjs](../metro.config.mjs) (`crypto` module alias for `@firmachain/firma-js` and its dependencies).
   - `QuickCrypto.podspec` executes Ruby to download, SHA-256 verify, and extract symbol-prefixed `QuickCryptoOpenSSL.xcframework`.
   - **Requirement:** Replace Podspec Ruby preparation with a SwiftPM `.binaryTarget(name:url:checksum:)` or deterministic pre-sync preparation script, preserving symbol isolation and validating real wallet encryption/decryption/signing on a clean cache.
3. **Gate 3 — `react-native-nitro-modules@0.37.2` (Remaining Nitro dependency for QuickCrypto)**
   - With `vision-camera` and `nitro-image` removed, `react-native-quick-crypto` is the **sole** remaining Nitro consumer.
   - `nitrogen/generated/ios/*.rb` injects generated sources, headers, C++20 settings, and Swift/C++ interop flags.
   - **Requirement:** Adopt upstream Nitro SwiftPM support once released, or maintain committed/generated `Package.swift` overrides that reproduce the `nitrogen` build configuration without Ruby.

---

### 2.2 SwiftPM Migration Execution Phases (After Gate Resolution)

1. **PR 2 — Pre-migration SwiftPM-ready upgrades & QR scanner replacement**
   - Upgrade Group B packages (`async-storage@3.2.1`, `netinfo@12.1.2`, `biometrics@1.0.0`, `get-random-values@2.1.0`, `screens@4.31.0`).
   - Add `ios/react-native-permissions.json`:
     ```json
     ["Camera", "FaceID", "Notifications"]
     ```
   - Replace `react-native-vision-camera`, `react-native-vision-camera-barcode-scanner`, and `react-native-nitro-image` with `react-native-camera-kit@18.0.1` in [qrCodeScannerModal.tsx](../src/components/modal/qrCodeScannerModal.tsx) (using existing `react-native-permissions` for camera permission checks) and validate QR scanning on both iOS and Android devices.
2. **PR 3 — SwiftPM PoC & Xcode Project Migration**
   - Run CocoaPods deintegration and SwiftPM injection on a dedicated branch:
     ```bash
     npx react-native spm add --deintegrate
     ```
   - Scaffold C-1 packages via `npx react-native spm scaffold` and wire C-2/C-3 custom `Package.swift` overrides.
   - Switch iOS builds from `ios/firma_station_mobile.xcworkspace` to `ios/firma_station_mobile.xcodeproj`.
   - Verify `npx react-native spm` sync and `yarn ios` Debug/Release builds.
3. **PR 4 — Clean-Environment Validation & CocoaPods/Ruby Removal**
   - Remove `ios/Podfile`, `ios/Podfile.lock`, `ios/Pods/`, `Gemfile`, `Gemfile.lock`, `.ruby-version`, and `.bundle/`.
   - Confirm `PrivacyInfo.xcprivacy` aggregation remains deterministic under SwiftPM.
   - Validate a clean install and Debug/Release archive build on a machine/environment **without Ruby or `pod`**.
   - Update [README.md](../README.md) and [docs/swiftpm-native-module-readiness.md](swiftpm-native-module-readiness.md).
   - *(Rollback path)* Run `npx react-native spm deinit` followed by `bundle exec pod install` to return to CocoaPods if a blocking issue emerges.

---

## CocoaPods / SwiftPM Coexistence Constraint

- **RN native modules cannot be split between CocoaPods and SwiftPM:** `npx react-native spm add` fails on CocoaPods-integrated projects unless `--deintegrate` is passed, because React Native core (`React`, Codegen, `ReactAppDependencyProvider`) cannot be linked through both managers simultaneously. Migrating RN native modules to SwiftPM is all-or-nothing.
- **Limited hybrid only under CocoaPods:** While keeping CocoaPods as the primary manager, individual pure Apple SDKs (such as `firebase-ios-sdk` via `spm_dependency` in `Podfile`, as used by `@react-native-firebase` v27) can be consumed via SwiftPM, though Ruby and `pod install` remain required.

## Remaining Decision Before Starting Track 2

- **Nitro (`react-native-quick-crypto`) & Firebase Timing (Gates 2 & 3):** Decide whether to proceed immediately with custom `Package.swift` overrides for `react-native-nitro-modules`, `react-native-quick-crypto`, and `@react-native-firebase/*`, or complete Track 1 (RN `0.89.1`) + PR 2 (QR scanner replacement & Group B upgrades) now and wait for upstream Nitro/RNFB SwiftPM manifests before removing CocoaPods.
