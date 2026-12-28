# SwiftPM Native Module Readiness

## Scope and conclusion

Reviewed on **2026-12-01**, using the current `package.json`, installed dependency sources, `ios/Podfile`, and `ios/Podfile.lock`. This is a source/distribution inventory, not a completed migration or build validation. No `spm add`, `spm scaffold`, Pod installation, or dependency updates were executed.

**Yes: this application uses native packages that currently provide CocoaPods integration but no shipped SwiftPM manifest in the inspected installation.** Among direct packages with a root Podspec, excluding React Native itself:

- **28** packages were found.
- **5** contain `Package.swift`.
- **23** have no `Package.swift` or `swiftpmConfig`.

These counts describe installed versions, not every historical or future upstream release. They do not mean all 23 are impossible to migrate: RN 0.88.1 includes a scaffolder for community libraries without manifests. They also do not prove the five manifest-bearing packages work together in this app.

The principal migration gates are **Google ML Kit barcode scanning**, **Quick Crypto's Podspec-driven binary preparation**, **Firebase native dependency mapping**, and **Nitro's generated bridging/build configuration**. This is not presently a demonstrated one-command, Ruby-free migration.

## Inventory

“Podspec only” below means the inspected npm package has a Podspec but no SwiftPM manifest/configuration; it is not an assertion that source cannot be packaged with SwiftPM. All versions are installed versions.

### Packages with a SwiftPM manifest

| Package | Version | Notes |
| --- | --- | --- |
| `react-native-quick-base64` | 3.0.2 | Root manifest and `swiftpmConfig` |
| `react-native-reanimated` | 4.8.0 | Root manifest; validate together with Worklets |
| `react-native-safe-area-context` | 5.11.1 | Root manifest and `swiftpmConfig` |
| `react-native-svg` | 15.16.1 | Root manifest and `swiftpmConfig`; preserve image/filter resources |
| `react-native-worklets` | 0.14.0 | Root manifest; validate together with Reanimated |

### Packages with Podspec-only integration in this installation

| Package | Version | Migration concern |
| --- | --- | --- |
| `@d11/react-native-fast-image` | 8.13.0 | SDWebImage, WebP/AVIF/SVG coders, libavif subspec mapping |
| `@notifee/react-native` | 9.1.8 | Core source subspec; notification/extension configuration |
| `@react-native-async-storage/async-storage` | 2.2.0 | Codegen, privacy resource bundle and persisted-state continuity |
| `@react-native-clipboard/clipboard` | 1.16.3 | Source/Codegen translation candidate |
| `@react-native-community/netinfo` | 11.4.1 | Source translation candidate |
| `@react-native-firebase/app` | 24.0.0 | Map `Firebase/CoreOnly`; native initialization/build configuration |
| `@react-native-firebase/messaging` | 24.0.0 | Map `Firebase/Messaging`, `FirebaseCoreExtension`, and RNFBApp |
| `@sbaiahmed1/react-native-biometrics` | 0.12.2 | Swift/ObjC integration and biometric credential behavior |
| `jail-monkey` | 2.8.4 | Source translation candidate; preserve security checks |
| `react-native-bootsplash` | 6.3.11 | Native launch resources and initialization |
| `react-native-device-info` | 14.1.1 | Source translation and privacy resource bundle |
| `react-native-gesture-handler` | 2.33.1 | Podspec Ruby utilities, Codegen and navigation interoperability |
| `react-native-get-random-values` | 2.0.0 | Native random source integration |
| `react-native-keychain` | 10.0.0 | Source/Codegen translation and existing credential accessibility |
| `react-native-nitro-image` | 0.15.2 | Nitrogen-generated sources, NitroModules and Swift/C++ interop |
| `react-native-nitro-modules` | 0.37.2 | Ruby build helpers, headers, C++/Swift runtime integration |
| `react-native-permissions` | 5.4.4 | Podfile-selected handlers, system frameworks and privacy resource bundle |
| `react-native-quick-crypto` | 1.1.10 | OpenSSL download/checksum/extraction, vendored XCFramework, Nitrogen bridges |
| `react-native-screens` | 4.30.1 | Source/Codegen translation and navigation integration |
| `react-native-vision-camera` | 5.2.4 | Nitrogen bridges, NitroImage and camera lifecycle |
| `react-native-vision-camera-barcode-scanner` | 5.2.4 | Google ML Kit barcode scanning plus Nitro/VisionCamera dependency chain |
| `react-native-webview` | 13.16.0 | Source/Codegen translation and dApp bridge behavior |
| `react-native-fs` | 2.20.0 | Autolinked despite being a dev dependency; no app usage found in the preceding audit |

The Pod lockfile records these native integrations. For example, it includes `RNFS`, `RNFastImage`, `RNFBApp`, `RNFBMessaging`, `RNNotifee`, `QuickCrypto`, `NitroModules`, `VisionCamera`, and `VisionCameraBarcodeScanner`. This is not merely a list of unused declarations. RNFS is the identified removal candidate; others include actively used application features.

## Highest-priority migration gates

### 1. Barcode scanning: native dependency distributed through Pods

Confirmed dependency chain:

```text
src/components/modal/qrCodeScannerModal.tsx
  → react-native-vision-camera-barcode-scanner@5.2.4
  → VisionCameraBarcodeScanner.podspec
  → GoogleMLKit/BarcodeScanning = 9.0.0
  → MLKitBarcodeScanning + MLKitVision
```

The installed Swift implementation imports `MLKitBarcodeScanning` and `MLKitVision` directly, so generating a manifest for the RN wrapper alone cannot remove this requirement. `ios/Podfile.lock` resolves `GoogleMLKit/BarcodeScanning (9.0.0)` and `MLKitBarcodeScanning (8.0.0)`.

Google's public [iOS barcode-scanning installation guide](https://developers.google.com/ml-kit/vision/barcode-scanning/ios) documents a Podfile installation. No official SwiftPM distribution for this exact ML Kit dependency was established in this review. The guide fetched during inspection illustrates an older `GoogleMLKit` version, so it is not sufficient evidence about every distribution option of version 9.0.0.

**Decision gate:** Verify an official compatible SwiftPM distribution, accept ownership of a versioned/checksummed binary wrapper including all transitive dependencies, or replace the iOS scanning backend (for example, evaluate Apple Vision/AVFoundation for the app's QR requirements). A community binary wrapper is not equivalent to upstream-supported SwiftPM. Do not remove the current dependency until device scanning behavior and failure handling are validated.

### 2. Quick Crypto: CocoaPods performs required preparation

`node_modules/react-native-quick-crypto/QuickCrypto.podspec` contains executable Ruby that:

- Downloads a symbol-prefixed static OpenSSL 3.6.2 archive if its header is missing.
- Checks a pinned SHA-256 digest and extracts the archive.
- Links `ios/openssl/QuickCryptoOpenSSL.xcframework` using `vendored_frameworks`.
- Loads Nitrogen-generated source/bridge configuration.
- Optionally prepares libsodium when `SODIUM_ENABLED=1`; this branch exists but was not established as enabled for this application.

A source-only generated `Package.swift` must not silently omit that preparation or link a generic OpenSSL instead. The Podspec explains that symbol prefixing prevents accidentally resolving calls against another library's OpenSSL.

**Decision gate:** Provide a maintained SwiftPM binary target or equivalent deterministic artifact preparation, preserve the checksum and symbol isolation, and carry over generated sources/header/compiler settings. Test on a clean machine/cache: an existing Pod installation may have already downloaded the required binary and mask an incomplete migration. Validate actual native wallet encryption/decryption, signing and legacy migration, not only Node mocks.

### 3. Firebase: upstream SwiftPM exists, RN wrappers still need integration

Firebase itself has an [official SwiftPM installation path](https://firebase.google.com/docs/ios/swift-package-manager). It is therefore incorrect to classify Firebase's underlying SDK as inherently CocoaPods-only.

However, installed RN Firebase app/messaging packages have no manifest. Their Podspecs request `Firebase/CoreOnly`, `Firebase/Messaging`, and `FirebaseCoreExtension`. RN's scaffolder does not automatically translate arbitrary external Pod names into remote Swift package products.

**Decision gate:** Explicitly map the required products to a compatible Firebase Apple SDK package version, preserve native initialization and messaging settings, and avoid installing the same SDK through both managers. `ios/Podfile.lock` currently uses Firebase 12.10.0; evaluate that version's package requirements rather than assuming today's latest documentation applies unchanged. Validate token refresh and foreground/background/terminated notification delivery and deep links.

### 4. Nitro, VisionCamera and permissions: preserve generated configuration

NitroImage, VisionCamera, its barcode scanner, and Quick Crypto load generated Ruby helpers under `nitrogen/generated/ios/`. For example, `NitroImage+autolinking.rb` adds generated sources and headers, a `NitroModules` dependency, C++20, and Swift/C++ interop settings. Translating only the top-level `source_files` patterns is insufficient.

Permissions are similarly configuration-sensitive: `ios/Podfile` calls `setup_permissions(['Camera','FaceID','Notifications'])`. The installed permissions Podspec reflects those handlers, but a clean install must reconstruct the selection without relying on a previous Ruby setup step mutating `node_modules`.

**Decision gate:** Generated bridges and compiler settings must be reproduced in committed/maintained manifests or repeatable JS/native generation. Validate a fresh install with Ruby/CocoaPods unavailable after migration setup, not just an incremental build on this workstation.

### 5. Fast Image and Notifee: more than a flat source list

- Fast Image is actively used for NFT/token/validator images. Its Podspec declares SDWebImage plus WebP, SVG and AVIF coders, including `libavif` subspecs. [SDWebImage 5.21.5 ships a SwiftPM manifest](https://github.com/SDWebImage/SDWebImage/blob/5.21.5/Package.swift); this does not establish that the entire coder dependency graph is automatically mapped. Check each product and required image format.
- Notifee is actively used in `index.js`, notification services, and app-state handling. The default `RNNotifee` Podspec includes core source via a subspec; `NotifeeCore` is not necessarily a separately downloaded proprietary binary in this configuration. Translate the active subspec/source set and any extension target setup rather than declaring the package impossible to migrate because of its name.

## What the RN scaffolder does and does not establish

RN's `scripts/setup-apple-spm.js` documents both `add --deintegrate` and `scaffold`. Its scaffolder, `scripts/spm/scaffold-package-swift.js`, translates supported source/build fields and links known RN siblings. For unrecognized external Pods it emits:

```text
Unknown dependency "…" — not wired into the scaffolded Package.swift. Edit manually if needed.
```

The Podspec reader also warns that its Ruby-free regex fallback can miss subspecs and environment-dependent build logic. Consequently:

- Missing `Package.swift` is not by itself a migration blocker.
- Successful manifest generation is not proof of complete native dependency integration.
- A Ruby-free end state requires eliminating reliance on Podspec evaluation, installation-time mutations and cached native artifacts, not merely removing `Podfile`.

## Recommended proof-of-concept order

1. Resolve ML Kit distribution or choose a QR-scanning alternative first; this is the clearest external distribution gate.
2. Prove Quick Crypto + NitroModules clean Debug/Release builds and real wallet round trips.
3. Map Firebase and the Fast Image coder graph; preserve Notifee and permissions behavior.
4. Translate remaining source-based packages; remove unused RNFS instead of porting it.
5. Run a fresh install/build without `pod` or Ruby available, then perform device credential/biometric, QR, notification, navigation and dApp signing tests.

Only after those gates pass should this repository claim that CocoaPods/Bundler/Ruby can be removed from its normal iOS setup and build workflow. Native source packages can often be adapted; **no package was proven fundamentally impossible to migrate by this source-only review**.
