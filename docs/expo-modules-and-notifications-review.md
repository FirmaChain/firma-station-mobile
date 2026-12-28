# Expo Modules and Notification Integration Review

## Scope and status

Recorded on **2026-12-02** for the current bare React Native application. This document captures architectural options, not an approved migration plan or a tested implementation. No Expo dependency has been installed and no notification provider, server API, or token format has been changed.

## Using Expo modules in a bare React Native app

Expo modules can be used in an existing bare React Native application without converting it to an Expo-managed workflow. Install and configure the Expo Modules infrastructure, then add the required modules individually.

The application can retain:

- Existing `ios/` and `android/` projects, native code and configuration.
- Direct Xcode and Android Studio builds.
- Existing React Native libraries and its own CI/release process.

Expo Go, Expo Router, EAS Build, and regenerating native projects through `prebuild` are not prerequisites. Native configuration still needs to be maintained manually or through an explicitly chosen configuration workflow. Expo Modules adds infrastructure dependencies; a module such as `expo-camera` is not a standalone dependency with no Expo foundation.

**Compatibility gate:** Verify the Expo SDK/module versions against this application's React Native **0.88.1** and React **19.3.0** before installation. Latest releases are not automatically a compatible combination. Review native changes from installation tools rather than accepting them blindly.

For QR scanning alone, Camera Kit is a smaller architectural change to investigate. If several Expo modules are desired, adopting Expo Modules may have broader value. Neither choice has been implemented or validated here.

## Current notification integration

The repository currently declares:

- `@react-native-firebase/app` and `@react-native-firebase/messaging` at `24.0.0`.
- `@notifee/react-native` at `9.1.8`.

Notification handling includes `src/services/notifications/index.ts`, background events in `index.js`, app-state handling, and notification deep-link routing. Existing behavior must be inventoried before replacing these integrations.

FCM and APNs remain the underlying Android and Apple delivery systems. Replacing the application's notification API with an Expo module does not eliminate those transport services.

## Two independent integration options

### Option A: Expo APIs with direct FCM/APNs delivery

Use `expo-notifications` for application-side notification APIs while retaining direct server delivery through FCM and APNs.

```text
Application: expo-notifications → native device push token
Server: FCM → Android / APNs → iOS
```

`getDevicePushTokenAsync()` retrieves the native token: an FCM token on Android and an APNs token on iOS. Expo Push Service is not involved. EAS Build is not required; native credentials and entitlements can be configured through the existing build/release process.

**Important:** An APNs device token is not an FCM registration token or an Expo push token. If the current server sends iOS notifications through Firebase Messaging using FCM registration tokens, switching the application's token API requires a corresponding server change or retaining the Firebase integration. Do not assume that every existing token or delivery path can be reused unchanged.

This option keeps transport under the application's control, but the server still handles provider-specific authentication, payloads, expiration and invalid tokens.

### Option B: Expo APIs with Expo Push Service

Use `expo-notifications` and obtain an Expo push token with `getExpoPushTokenAsync()`. Send notifications through Expo's service.

```text
Application: expo-notifications → Expo push token
Server → Expo Push Service → FCM / APNs → device
```

This gives the server a common sending interface. It does not remove FCM/APNs: their credentials still need to be configured for the application. Expo project identification and service setup are needed; using Expo Push Service does not require adopting EAS Build.

Server changes include:

- Registering and storing Expo tokens separately from existing native/provider tokens.
- Migrating payload construction and delivery calls to the Expo API.
- Processing push tickets and receipts, retry/backoff, and invalid-token cleanup.
- Reviewing external-service availability, data handling and service limits.

This is a separate backend/operational decision, not a necessary consequence of adopting Expo Modules.

## Potential API consolidation

`expo-notifications` provides APIs for permissions, push-token acquisition, notification receipt and interaction, local/scheduled notifications, Android channels, and badges where supported by the platform.

These overlap with responsibilities currently handled by Firebase Messaging and Notifee, but should not be treated as a drop-in replacement for every existing behavior.

Before removing either package, verify:

1. Permission requests and changes, including denied permissions and Android notification permission.
2. Token registration, refresh, application reinstall, invalid-token cleanup, and migration of stored server tokens.
3. Foreground, background and terminated-app delivery on both platforms.
4. Data-only/silent messages and background-task requirements. OS restrictions still apply; background execution is not guaranteed.
5. Local display, channels, sounds, badges, grouping and any advanced Notifee features actually used.
6. Notification presses, cold-start deep links, wallet-lock gating, and navigation readiness.
7. Absence of duplicate notifications, competing handlers or mixed token types during rollout.
8. Physical-device behavior. Successful compilation or a simulator test is not sufficient evidence of production push delivery.

Firebase Messaging may be removable after parity is proven. Firebase app infrastructure is removable only if no remaining Firebase functionality or native dependency needs it. Notifee removal similarly depends on the features actually used.

## Recommended decision sequence

1. Establish a compatible Expo Modules/SDK version matrix for RN 0.88.1 before changing dependencies.
2. Inventory current notification behavior and determine whether iOS server delivery uses APNs tokens directly or FCM registration tokens.
3. If Expo adoption is worthwhile, evaluate **Option A first** to separate application API consolidation from introducing a new delivery service.
4. Implement a proof of concept on a separate branch and validate real Android/iOS devices, existing token migration and deep links.
5. Decide independently whether Expo Push Service offers enough server-side value to justify Option B.
6. Remove redundant libraries only after feature parity and a rollback plan are established.

No replacement is approved solely because one public API appears simpler. Keep the current working FCM/APNs/Notifee integration until compatibility and behavior are demonstrated.

## References

- [Install Expo modules in an existing React Native project](https://docs.expo.dev/bare/installing-expo-modules/)
- [Expo Notifications API](https://docs.expo.dev/versions/latest/sdk/notifications/)
- [Send notifications directly through FCM and APNs](https://docs.expo.dev/push-notifications/sending-notifications-custom/)
- [Expo Push Service sending API](https://docs.expo.dev/push-notifications/sending-notifications/)
- [Expo push notification setup](https://docs.expo.dev/push-notifications/push-notifications-setup/)

These are moving documentation links. Verify the instructions for the selected compatible SDK version rather than applying the latest SDK's requirements without review.
