# Gesture Handler 3 and Sortables Migration Plan

## Goal & Target Versions

Replace the four drag-to-reorder implementations without changing wallet selection, favorites, contract data, or persisted storage formats.

| Component | Current | Target |
| --- | --- | --- |
| `react-native-gesture-handler` (RNGH) | `2.33.1` | `3.5.1` (exact) |
| Reordering library | `react-native-reorderable-list@0.18.3` | `react-native-sortables@1.10.1` (exact) |
| React Native | `0.88.1` | Unchanged |
| Reanimated | `4.8.0` | Unchanged |
| Worklets | `0.14.0` | Unchanged |
| Architecture | New Architecture | Required; keep enabled |
| JavaScript stack navigator | Installed `@react-navigation/stack@7.12.2`; manifest `^7.12.2` | Keep the resolved version unless a compatibility gate requires a separately reviewed change |

This is a plan, not an implementation or a successful-build report. No dependency installation, native build, or application modification is part of creating this document. All commands below are for the subsequent implementation.

### Evidence and scope

Repository source reviewed: `package.json`, `babel.config.js`, `App.tsx`, `index.js`, all four list files below, `favoritesModal.tsx`, `customModal.tsx`, both wallet-modal callers, `src/organisms/wallet/assets/index.tsx`, `src/components/parts/containers/conatainer.tsx`, `refreshScrollView.tsx`, stack navigation configuration, the installed stack gesture implementation, the existing Node test harness, and iOS Pod configuration.

Target API facts were checked against the published npm tarballs for exactly RNGH `3.5.1` and Sortables `1.10.1`, without installing them into the repository. This confirms API availability, not end-to-end native compatibility.

## Current Usage Inventory

### Shared baseline

- Exactly four application files import `ReorderableList`, `reorderItems`, and `useReorderableDrag`.
- Each has its own `GestureHandlerRootView`. **`App.tsx` has no application-wide gesture root.** Its tree is `ErrorBoundary → SafeAreaProvider → Redux Provider → PersistGate → NotificationBootstrap → StatusBar/Router`.
- All four lists enable scrolling, enable dragging only in edit mode, and initiate dragging through a menu icon's `TouchableOpacity.onLongPress`. Each `onReorder({ from, to })` skips unchanged indices before calling `reorderItems`.
- None of the four lists has a `RefreshControl`, `onRefresh`, or an enclosing `RefreshScrollView` in the reviewed list-parent paths. Do not invent pull-to-refresh behavior during migration.
- `babel.config.js` already places `react-native-worklets/plugin` last, after `module-resolver`. Preserve this; do not add the obsolete Reanimated Babel plugin alongside it.
- `index.js` installs application shims, random values, crypto, and notification handlers; it currently has no RNGH side-effect import. Check the exact target installation requirements before deciding whether an entry import is necessary; do not reorder existing security/bootstrap initialization casually.

### `src/components/modal/modalItemsForFavorites.tsx`

- Receives `data: IFavoriteProps[]`, selected address, edit mode, and separate selection/edit callbacks from `FavoritesModal`.
- Uses key `item.address + item.name`; the same address can have distinct favorite names. Preserve identity semantics, and test for concatenation collisions before changing the key format.
- `FavoriteListItem` uses `useReorderableDrag`; only its edit-mode menu icon starts a long-press drag. Outside edit mode it shows a radio indicator. Row taps select address/memo normally or invoke the favorite-edit callback in edit mode.
- Each sortable item includes the favorite row **and its `RemoveConfirmBox`**. Removal confirmation expands/collapses with core RN `Animated`; rows also have optional memo text. Heights are not fixed.
- Local gesture root has `minHeight: 300` and the background color; list has `maxHeight: 450`.
- `adjustFavoriteList` replaces only the active wallet owner's favorite array and calls `StorageActions.handleFavorite(newList)`. Removal uses that same persistence path and shows a toast. Ordering is parent/Redux-controlled, not held in local list state.
- Empty state is outside this file: `favoritesModal.tsx` renders a 300-point `NO_FAVORITE` notice, hides Edit, and resets edit mode when no favorites remain. Its sheet container is capped at 500 points and has a separate header.
- `FavoritesModal → CustomModal → React Native Modal` is the modal path. There is no outer scroll view and no refresh gesture.

### `src/components/modal/modalWalletList.tsx`

- Converts wallet labels into `{ key: originalIndex, label }` items and holds the reordered array in `listData`. The original key remains stable during local reorders; rendered `index` identifies the current selection position.
- `WalletListItem` uses `useReorderableDrag` on an edit-only, padded menu icon. Row selection is disabled while editing; otherwise it calls `onPressEvent(index)` and updates `selected`.
- Uses `FlatList<Item>` ref, first-row height measurement (`containerSize`), `getItemLayout`, one-time `scrollToIndex(initVal)`, and `onScrollToIndexFailed → scrollToOffset`. These APIs cannot be copied to `Sortable.Grid`.
- Local root sets background; list is capped at 450 points. Header stays outside the list. The outer modal container is capped at 500 points, with an iOS-only bottom margin of 25.
- `onReorder` sets `listData`; an effect then calls `recreateList`. This serializes labels with `/`, recalculates the original selected wallet's index by label (`initValLabel`), invokes `handleEditWalletList(result, newIndex)`, and updates `selected`. The effect also runs on initial mount.
- Both `src/organisms/loginCheck/inputBox.tsx` and `src/organisms/welcome/selectWallet/index.tsx` show this component inside `CustomModal`. Their async callbacks call `setWalletList`, reload via `getWalletList`, persist `lastSelectedWalletIndex`, and update selection.
- `data === null` becomes an empty array; this file has no explicit empty-message component. No refresh control or outer scroll view is present around the modal list.
- Existing synchronization caveats: local state initializes from props but is not automatically replaced on each later `data` change; `initValLabel` memoization omits `data`. Preserve correct behavior under the parents' async reloads rather than adding an effect that overwrites an in-progress reorder.

### `src/organisms/wallet/assets/cw20List.tsx`

- Maps context-provided contracts into `initialData` with address keys; explicit key extractor is `item.address`. `CW20Item` starts drag only from its edit-mode menu icon.
- Displays contract image/name, explorer address link, symbol, label, supply, and balance. The outer row is disabled, but child controls include explorer navigation, removal selection, and removal confirmation. Preserve their behavior.
- Confirmation expansion and edit icons use core RN `Animated` and layout animation helpers. Last-item styling depends on render index.
- Root wraps only the populated list, with background and `paddingBottom: 80`; the list currently has `maxHeight: 99999`. These values are not an appropriate scrolling contract for the replacement grid.
- Shows `NoticeItem(CW20_NOT_EXIST)` when the active wallet has no stored contracts or no contracts on the current network. Otherwise renders the current-network count header and list.
- `recreateList` clones reordered objects, updates context using `handleUpdateCW20WholeData(newCWData, queryKey)`, then defers Redux persistence with `setTimeout(..., 0)`. It saves `{ address, type: 'CW20', network }` for the current network ahead of unchanged other-network contracts, scoped to the active wallet address.
- Removal updates context and Redux immediately, clears confirmation state, and shows a toast. Reorder must not bypass either context or persistence.

### `src/organisms/wallet/assets/cw721List.tsx`

- Same list/root/edit/key/empty-state pattern as CW20, using `CW721_NOT_EXIST`, `cw721Contracts`, `handleUpdateCW721WholeData`, and type `CW721`.
- `CW721Item` navigates to `Screens.CW721` outside edit mode; editing disables that outer navigation. Its menu icon starts drag; separate controls select/confirm removal.
- Rows include asynchronously populated NFT thumbnails/count and loading/no-minted states. Thumbnail cache updates are keyed by contract and `queryKey`. Those updates and confirmation expansion can change measured layout during a drag.
- `recreateList` updates context immediately and persists current-network order through the same deferred Redux pattern while preserving other networks. Removal uses the immediate context/Redux path and toast.

### Asset parent and modal layout

- `src/organisms/wallet/assets/index.tsx` contains title controls, CW20/CW721 tabs, and one mounted list at a time. Switching tabs resets edit mode. Data comes from `useCWContext`; `useCW20`/`useCW721` fetch on mount/effect, not through pull-to-refresh here.
- `Container` (`conatainer.tsx`, existing spelling) is a flex `View` with header/title, not a scroll view. The asset parent uses `height: '100%'`, flex children, margins, and several `overflow: 'hidden'` boundaries. A bounded scrolling viewport and drag-overlay clipping need explicit validation.
- `CustomModal` uses a transparent native RN `Modal`, full-height root `View`, backdrop `Pressable`, and an animated bottom sheet with a keyboard-dismiss `Pressable` around children. It implements opacity/translation, keyboard offset, safe-area padding, and lifecycle dismissal, **not a pan-to-dismiss gesture**. It currently provides no gesture root of its own.
- `RefreshScrollView` is used elsewhere in the app. Its internal ref and refresh lifecycle are private; it is not currently an ancestor of these four lists. No shared refresh-wrapper refactor is required for this migration.

## Key Technical & Compatibility Considerations

### 1. Replace the list contract, not just the component name

Use the default `Sortable` import and `Sortable.Grid` with `columns={1}`, insertion ordering (`strategy="insert"`), `customHandle`, and `sortEnabled={isEdit}`. Replace the old drag hook/touchable handler with `Sortable.Handle` around the menu-icon hit area, rendered only in edit mode. Preserve padded handle targets, especially the wallet handle. Set and device-test an explicit `dragActivationDelay` matching the current long-press feel; do not accidentally turn all row touches into immediate drags.

The exact `1.10.1` API uses **`sortEnabled`**, not `dragEnabled`. `Sortable.Handle` requires `customHandle` on the containing grid. Keep row/remove/link touch targets distinct from the handle; avoid nesting an obsolete `onLongPress={drag}` inside it.

`onDragEnd` receives `{ data, fromIndex, toIndex, ... }`, with `data` already reordered. Use an ordinary **JavaScript callback**, guard unchanged indices, and pass that array directly into the existing persistence function. Do not run `reorderItems` on it again, and do not persist from the high-frequency `onOrderChange` callback. Sortables explicitly does not expose the computed `data` field to a worklet callback; do not add a `'worklet'` directive to persistence callbacks.

Conceptual wiring (not a complete file replacement):

```tsx
import Sortable from 'react-native-sortables';

<Sortable.Grid
    columns={1}
    strategy="insert"
    customHandle
    sortEnabled={isEdit}
    data={items}
    keyExtractor={keyExtractor}
    renderItem={renderItem}
    scrollableRef={scrollRef}
    onDragEnd={({ data: reordered, fromIndex, toIndex }) => {
        if (fromIndex === toIndex) return;
        persistOrder(reordered);
    }}
/>
```

Use the library's exported generic types, such as `SortableGridDragEndCallback<T>` and `SortableGridRenderItem<T>`. The grid is not a virtualized `FlatList`: it does not inherit list `style`, `ref`, `getItemLayout`, `scrollEnabled`, or failure callbacks. Put styling and scrolling on surrounding views/scroll containers. Budget memory and initial render time for long wallet/favorite/contract collections.

### 2. Scrolling, auto-scroll, and dynamic measurement

- Give each list one vertical `Animated.ScrollView` from Reanimated, backed by `useAnimatedRef<ScrollView>()` with a type compatible with the target RN/Reanimated declarations. Pass that animated ref to `scrollableRef`. A regular `useRef<FlatList<...>>` is not a substitute.
- Put modal viewport caps on the scroll container, not the grid. Keep headers outside the scrolling content. Preserve minimum empty/populated sheet sizing without making a flex child expand past the 500-point sheet cap on small screens or with the keyboard open.
- In assets, allocate a real remaining-height viewport using bounded flex ancestors; review the parent's `height: '100%'` against the title/tab heights. Move the existing 80-point bottom spacing to scroll content padding and remove the `maxHeight: 99999` workaround.
- Leave ordinary scrolling available outside edit mode. Start with documented auto-scroll defaults, then test top/bottom activation, velocity, overscroll, and Android New Architecture interval behavior on devices. Do not disable the host scroll view throughout a drag without confirming auto-scroll still works.
- Avoid nested same-axis scroll containers. If a future parent scrolls, wire the actual scroll owner rather than passing an unrelated ref.
- Preserve variable row heights. Exercise favorite memo rows, removal confirmations, long wallet labels, and CW721 thumbnail arrivals. Close or freeze confirmation expansion during an active drag only if measurement testing shows a problem; any such behavior change requires explicit acceptance.
- Check drag shadows/overlays against asset `overflow: 'hidden'` and modal sheet bounds. Use Sortables' documented layer/portal facilities only if necessary, and keep their providers/outlets inside the appropriate native modal root.
- Preserve current absence of pull-to-refresh. Regression-test existing `RefreshScrollView` screens because the RNGH/root change is global. If refresh is later added to these grids, it belongs to the scroll owner and must not activate during sorting; that is separate scope.

### 3. Gesture root placement

Add a single application-window `GestureHandlerRootView` with `flex: 1` in `App.tsx`, enclosing the provider/navigation content while keeping `ErrorBoundary` protection. This gives stack gestures and ordinary screens the same root; root coverage should not begin only inside an asset list.

A native RN `Modal` creates a separate Android native surface: **an App-level root alone is not sufficient for modal content**. Prefer replacing `CustomModal`'s full-height root `View` with `GestureHandlerRootView`, retaining `styles.root`, on both platforms. This centralizes modal coverage for header, sheet, and list and avoids platform-conditional layout differences. Validate iOS separately rather than assuming Android behavior proves it works there.

After central coverage works, remove the four local list roots and transfer their background/min-height/padding to ordinary containers/scroll content. Do not blindly remove modal roots simply to achieve literally one root in the entire React tree: the intended arrangement is one application-window root plus one per native modal surface. Nested modal components must likewise cover each actual native surface. Changing `CustomModal` affects other modal consumers, so test backdrop dismissal, keyboard dismissal, safe areas, and toast layering beyond just the two reorder modals.

### 4. RNGH 3.5.1 and navigation 7.12.2 compatibility gate

- Published RNGH 3 documentation in the package states minimum RN `0.82`; RN `0.88.1` exceeds that floor. Keep New Architecture enabled (`android/gradle.properties` already sets `newArchEnabled=true`); verify the effective iOS configuration at build time too.
- Sortables `1.10.1` declares RNGH `>=2.0.0` and Reanimated `>=3.0.0`, documents Reanimated 3/4 and RNGH 2/3 support, and selects its RNGH 3 adapter when `useManualGesture` exists. This is stronger evidence than peer-range satisfaction alone, but does not certify RN `0.88.1` plus Worklets `0.14.0` on both devices.
- The installed stack `7.12.2` declares RNGH `>=2.0.0`, but `src/views/GestureHandlerNative.tsx` still imports legacy `PanGestureHandler`, its property/event types, and `State`. RNGH **3.5.1 still exports these**, with `PanGestureHandler` marked deprecated. Deprecation does not itself mean removal or runtime failure.
- Inspect target handler validation: it rejects invalid offset tuples and combinations of `minDist` with active/fail offsets. The reviewed stack activation utility uses signed offsets (for horizontal navigation, `activeOffsetX` with `failOffsetY`) and does not add `minDist`; no prohibited combination was found there. This does not replace runtime validation of mounted cards and refs.
- App stack configuration sets `gestureDirection: 'horizontal'` with a custom translation interpolator; it does not explicitly enable gestures. Stack defaults normally enable swipe-back on iOS, not Android. Verify the actual effective per-screen behavior. Android system back/predictive-back is a separate check, not proof of JS stack pan compatibility.
- Before proceeding, mount the real navigator under RNGH 3 in Debug and Release, push/pop screens, complete and cancel swipe-back, and check for missing exports, invalid refs/handler tags, root errors, or runtime prop-validation failures. Test edge swipes while vertical lists scroll and while a drag handle is active.
- Do not silently disable swipe-back, switch to native-stack, or edit `node_modules` to make tests pass. If this gate fails, stop and either select a reviewed compatible stack release/maintained patch in separately approved scope or roll back RNGH. Keep the target version goal explicit rather than declaring compatibility from semver peers.

### 5. TypeScript, lint, and unit tests

- Use typed items/callbacks instead of introducing `any` casts to mask old FlatList props or animated-ref mismatches. Favorites use `IFavoriteProps`; contract lists use their CW context item types; wallet items retain stable numeric keys with string key extraction.
- Remove unused drag hooks, `FlatList` imports, old list refs, failure handlers, and unnecessary local root imports as files migrate. Preserve `react-native-worklets/plugin` as the final Babel plugin.
- Re-evaluate hook dependencies in touched callbacks, especially favorite owner address and wallet label selection. Avoid persisting a previous wallet/network snapshot after account/tab/network switches or async refresh completion. Preserve other owners/networks exactly.
- Existing tests use `node:test` and custom TypeScript/module stubs, not a Jest/RNGH native harness. Extend that style for pure ordering/persistence and callback routing; do not assume Node can execute native gestures/Reanimated. Update relevant component stubs only where needed, without weakening existing assertions.
- Add tests for no-op drops, insertion ordering in both directions, selected-wallet identity after movement, serialization with no trailing `/`, favorite-owner isolation, contract-network isolation, removal after reordering, and stale/cancelled drag results after data-scope changes. No-op drops should not introduce extra persistence writes beyond the existing wallet mount effect.
- `lint:check` compares against `scripts/lint-warning-baseline.json`. New warnings must be fixed, not hidden by expanding the baseline. Native/manual checks remain mandatory even when unit tests pass.

## Step-by-Step Implementation Plan

### Step 1 — Establish a reversible baseline

1. Use an isolated implementation branch and record the baseline revision, installed package versions, device/OS versions, and current static/build results. Preserve unrelated working-tree edits; in the planning snapshot `ios/firma_station_mobile.xcodeproj/project.pbxproj` already has a local modification.
2. Capture current behavior on all four surfaces, including both wallet-modal entry points. Use only test wallets/contracts; never export secrets into logs or screenshots.
3. Record long-list startup/scroll behavior and selected-wallet initial scrolling. Run the static commands below before installation to distinguish pre-existing issues.
4. Save the exact current `package.json`, `yarn.lock`, `ios/Podfile.lock`, and relevant source/native diffs for targeted rollback. No storage-schema migration is planned.

### Step 2 — Install pinned dependencies and rebuild native integration

Use the repository's Yarn `4.19.0` and supported Node (`^24.3.0 || ^26.0.0`). In the implementation branch:

```sh
yarn remove react-native-reorderable-list
yarn add --exact react-native-gesture-handler@3.5.1 react-native-sortables@1.10.1
yarn why react-native-gesture-handler
yarn why react-native-sortables
yarn why react-native-reanimated
yarn why react-native-worklets
```

Keep RN, Reanimated, Worklets, and the resolved navigation version unchanged. Inspect peer diagnostics and lockfile changes; reject incidental package upgrades. Removing the old package temporarily breaks its imports until Step 4; do not ship that intermediate state or spend time making the old list run under RNGH 3.

Activate Ruby **4.0.5** using the repository's documented version-manager setup; confirm `ruby --version`, Bundler `4.0.3`, and bundled CocoaPods `1.17.0`:

```sh
ruby --version
bundle --version
BUNDLE_FROZEN=true bundle install
(cd ios && bundle exec pod install)
```

Use ordinary `pod install` for this intentional native dependency update, not `--deployment` against the old Pod lock. Inspect resulting Pod/native project changes and preserve existing custom native work. Do not delete lockfiles, run broad `pod update`, use system Ruby/unbundled `pod`, or change architecture/framework settings as a workaround. On the resulting locked revision, CI should use `yarn install --immutable` and `(cd ios && bundle exec pod install --deployment)` under the pinned Ruby/Bundler setup.

### Step 3 — Establish roots and pass the navigation smoke gate

1. `App.tsx`: add application root coverage as described above, preserving the provider tree and error boundary.
2. `src/components/modal/customModal.tsx`: replace the modal surface root with a full-height gesture root without changing sheet animation, backdrop order, keyboard logic, or safe-area behavior.
3. `babel.config.js`: verify only; no plugin change is expected. Check target installation guidance against `index.js` without disturbing bootstrap order.
4. Rebuild the native app and smoke-test navigation before diagnosing grid-specific gestures. If the legacy stack fails with RNGH 3.5.1, stop at the compatibility gate rather than migrating more screens against a broken navigator.

### Step 4 — Migrate lists, one surface at a time

Use a consistent shared pattern, but keep persistence domain-specific. A helper is optional; do not introduce a generic abstraction that obscures wallet/network scope.

#### 4a. `src/components/modal/modalItemsForFavorites.tsx`

1. Replace old library imports/hook with `Sortable`, typed grid callbacks, animated scroll ref, and a bounded animated scroll view.
2. Keep `minHeight: 300`, background, and the 450-point scroll cap on appropriate surrounding containers, within the parent sheet budget. Remove the list-local gesture root once modal coverage is confirmed.
3. Render each favorite row and its confirmation box as one grid item. Wrap only the edit menu area in `Sortable.Handle`; preserve non-edit radio and both row-selection modes.
4. On changed `onDragEnd`, call `adjustFavoriteList(reordered)` directly. Preserve owner filtering and deletion/toast behavior. Include current owner state in callback dependencies; reject a drag completed after its owner/data scope has changed.
5. Verify `favoritesModal.tsx` still owns the empty notice, header, Add/Edit/Done behavior, and modal-close reset. No parent scroll wrapper should be added.

#### 4b. `src/components/modal/modalWalletList.tsx`

1. Replace `FlatList` ref and list props with an animated scroll owner plus one-column grid. Preserve keys attached to local wallet items and the padded edit handle. Retain header placement and platform margins.
2. On changed drag end, call `setListData(reordered)` and keep a single persistence path through the existing effect/recreation logic; do not also invoke the parent callback directly and double-write.
3. Replace index-scrolling APIs with scroll-view coordinates. Prefer measuring each keyed row's actual Y coordinate/height inside grid content, then call `scrollTo({ y, animated: false })` once the selected row and viewport are laid out. A verified uniform-height calculation is acceptable only if long labels/font scaling truly keep rows equal. Clamp to content bounds and support invalid/empty selection without an exception.
4. Remove `getItemLayout`, `onScrollToIndexFailed`, `scrollToIndex`, and `scrollToOffset`. Reset one-time positioning on modal remount, not on every drop or layout tick.
5. Preserve selection by wallet identity and the slash-delimited storage contract while recomputing its new displayed index. Define synchronization of parent reloads versus local drag state so the callback's async `WalletList()` response cannot restore stale order or cause a persistence loop.
6. Test `loginCheck/inputBox.tsx` and `welcome/selectWallet/index.tsx` callbacks unchanged first. Make narrowly scoped caller changes only if required to retain selection/async correctness; do not change wallet credentials or storage format.

#### 4c. `src/organisms/wallet/assets/cw20List.tsx`

1. Keep empty notice/count and all row content; replace the populated list with grid plus animated scroll owner. Remove local gesture root and oversized list max-height; retain bottom breathing room in scroll content.
2. Replace the menu long-press hook with an edit-only handle. Keep explorer links/removal controls functional and last-item decoration correct after movement.
3. Send reordered data directly to `recreateList`. Preserve the context `queryKey`, cloned contract data, deferred Redux update, other-network contracts, and active-wallet scoping. Guard against stale drops after owner/network changes; do not persist grid-only metadata into contract descriptors.
4. Confirm removal still uses its immediate context/Redux path, including the missing-storage branch.

#### 4d. `src/organisms/wallet/assets/cw721List.tsx`

1. Apply the same scrolling/handle/persistence migration using CW721 types and callbacks.
2. Preserve normal row navigation, edit-mode navigation disabling, thumbnail caching, loading/count displays, and confirmation behavior.
3. Test delayed thumbnail completion while dragging and after navigation away/back. Stable address keys must not cause redundant thumbnail reads simply because positions change.

#### 4e. `src/organisms/wallet/assets/index.tsx` and cleanup

1. Ensure the title and tabs reserve height and the mounted list fills only the remaining viewport. Correct the `height: '100%'` layout only as needed for a bounded scroll area; do not add a second vertical scroll parent.
2. Keep tab changes resetting edit mode and existing Add-contract modal behavior. Verify tab switches and add/remove updates cannot commit a stale drag to the wrong list.
3. Remove all remaining old-library imports/usages, transfer visual styles from removed roots, and verify no extra root splits a screen's gesture relationships.
4. Inspect lockfiles/autolinking for old-library leftovers. Reset Metro once (`yarn start --reset-cache`) and rebuild native binaries; a JS reload alone cannot validate a native RNGH major upgrade.

### Step 5 — Tests, builds, and review

Add focused Node regressions, run the checklist below, and review the final source/dependency/native diff as one coherent migration. Record actual commands, exit codes, device models/OS versions, and any existing failures separately. Do not report unrun manual tests or builds as passing.

## Verification & Rollback Checklist

### Static and automated checks

Run from repository root:

```sh
yarn tsc --noEmit
yarn lint:check
node --test __tests__/*.test.mjs
git diff --check
rg -n 'react-native-reorderable-list|useReorderableDrag|reorderItems|ReorderableList' src App.tsx package.json yarn.lock
```

- [ ] TypeScript succeeds without compatibility casts hiding incorrect grid props.
- [ ] Lint baseline check succeeds without baseline inflation.
- [ ] Existing and new `node --test` cases pass. `yarn test` is the repository-script equivalent.
- [ ] Old-library search has no migration leftovers (a no-match `rg` exit status of 1 is expected).
- [ ] Dependency tree contains intended exact versions; no incidental RN/Reanimated/Worklets/navigation upgrades.
- [ ] Frozen JS and deployment-mode Pod installation succeed on the updated lockfiles.

### Android native build and real-device checks

Use the repository JDK configuration (`.java-version`) and Android SDK setup:

```sh
(cd android && ./gradlew assembleDebug)
```

Install the resulting Debug app on a real Android device, with Metro available as required. If using the CLI, `yarn android` builds/installs through the existing script. Capture native logs during root/handler failures; do not expose wallet secrets.

- [ ] Cold launch and stack push/pop work; no native/JS version mismatch or missing gesture root.
- [ ] All four surfaces pass the common matrix below, including both wallet-modal entry points.
- [ ] Device system back (and predictive back where supported) behaves normally with and without an open modal.
- [ ] Check the current Android JS swipe-back setting. If disabled by stack defaults, record it as baseline-disabled rather than calling it tested; exercise a temporary development-only enabled-gesture route to validate stack pan interoperability, then remove the override. Do not ship an unsolicited navigation behavior change.
- [ ] Auto-scroll reaches both ends of long lists on New Architecture without dropped touches or unexpected refresh.
- [ ] App background/foreground, modal dismissal/reopening, keyboard visibility, and interrupted drags leave no stuck item/overlay or late persistence into a different scope.

### iOS Release build and real-device checks

After Pod installation, verify the workspace/scheme and build Release against the simulator SDK without requiring signing:

```sh
xcodebuild -list -workspace ios/firma_station_mobile.xcworkspace
xcodebuild \
  -workspace ios/firma_station_mobile.xcworkspace \
  -scheme firma_station_mobile \
  -configuration Release \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/firma-sortables-release \
  CODE_SIGNING_ALLOWED=NO \
  build
```

- [ ] Release `xcodebuild` succeeds with a fresh derived-data path, not only a hot-reloaded Debug session.
- [ ] A signed Release/device build also installs and runs on a real iPhone using the project's normal signing setup. The unsigned simulator build does not prove device compatibility.
- [ ] Complete **and cancel** horizontal swipe-back from Assets, CW721 details, Select Wallet, and representative send/favorites parent flows where the route has a previous stack entry. Verify vertical scrolling and handle drags do not trigger accidental back navigation.
- [ ] Repeat navigation away/back and tab detach/reattach cycles; Sortables documents an iOS New Architecture/RNGH 2 stuck-drag issue that RNGH 3 addresses. Verify it remains fixed here rather than assuming the documented fix proves this app's lifecycle behavior.
- [ ] Repeat modal, safe-area, backdrop, keyboard, and interruption checks on iOS; test swipe-back again after modal dismissal.

### Common four-surface manual acceptance matrix

Run on both Android and iOS real devices. Test zero, one, and many items; first-to-last, last-to-first, adjacent, and no-op drops; fast repeated operations; edit toggling; and larger system text. Only edit handles should initiate sorting, while ordinary scrolling remains available in either mode.

| Surface | Required behavior and persistence checks |
| --- | --- |
| Favorites modal | Correct address/memo selection and radio display; edit-row navigation; Add/Edit/Done; handle-only drag; memo/confirmation variable heights; cancel/confirm removal after reorder; last-item removal shows `NO_FAVORITE`; reopen/restart preserves order for the correct owner only. |
| Wallet modal | Both login and welcome/select-wallet entry points; initial selected wallet visible even near the bottom; radio follows identity after reorder; row taps disabled during edit; correct slash serialization/new index; rapid drops and async parent reloads do not revert order; reopen/restart keeps order and selected wallet; null/empty/invalid selection does not crash. |
| CW20 assets tab | Empty notice/count; edit-only handles; normal explorer link; confirmation and removal; current-network order survives navigation/restart; switching owner/network preserves unrelated data; long-list bottom content remains reachable above reserved padding. |
| CW721 assets tab | Same ordering/isolation/removal checks; normal row opens the correct contract; edit mode prevents row navigation; loading/no-minted/thumbnail states survive reordering; async thumbnail/layout updates do not jump or strand the dragged row. |

Also verify non-sortable `CustomModal` consumers, Add-contract modal, wallet home refresh, and CW721-detail refresh still work after global RNGH/root changes. Existing pull-to-refresh must remain functional where present and must not appear unexpectedly on the four migrated lists.

### Release gates

- [ ] Navigation legacy-handler compatibility is demonstrated in runtime, not inferred from peer dependencies or deprecation annotations.
- [ ] All four persistence paths retain existing storage schemas and wallet/network isolation.
- [ ] Long-list performance is acceptable despite the loss of FlatList virtualization; compare against baseline and stop if it materially regresses supported datasets.
- [ ] Builds/static tests and both-device manual results are attached to the implementation review; unresolved blockers mean no release.

### Rollback path

1. Stop rollout for crashes, broken swipe-back, stuck modal drags, selection corruption, lost/cross-network order, or unacceptable rendering performance.
2. Revert only migration-owned source, root/layout, test, and dependency/native lockfile changes to the recorded baseline. Preserve unrelated local/native project edits. Do not use a destructive repository-wide reset.
3. Prefer restoring the recorded `package.json` and `yarn.lock` together. If explicitly reconstructing the original dependency choices instead, use:

   ```sh
   yarn remove react-native-sortables
   yarn add --exact react-native-gesture-handler@2.33.1 react-native-reorderable-list@0.18.3
   ```

   Restore the four original ReorderableList implementations and their roots/scroll APIs as a coherent set; do not leave Sortables imports with the old dependency set. Compare reconstructed lockfiles against baseline to avoid incidental upgrades.
4. Restore the matching baseline `ios/Podfile.lock` and migration-owned native changes, reinstall JS dependencies from the restored lock, then under Ruby 4.0.5 run `(cd ios && bundle exec pod install --deployment)`. Rebuild both native binaries and reset Metro if stale native/JS artifacts remain; do not distribute only an OTA JS rollback across different native RNGH versions.
5. Re-run static checks, Android `assembleDebug`, iOS Release `xcodebuild`, and baseline reorder/selection/swipe-back smoke tests. No data conversion or clearing of wallet storage should be necessary because this plan deliberately preserves existing persistence formats.

## Version-Specific References

- [RNGH 3.5.1 registry metadata](https://registry.npmjs.org/react-native-gesture-handler/3.5.1): inspect the published tarball's `README.md`, `src/index.ts`, and `src/handlers/PanGestureHandler.ts` for requirements, legacy exports, and runtime validation.
- [Sortables 1.10.1 registry metadata](https://registry.npmjs.org/react-native-sortables/1.10.1): inspect `README.md`, `src/types/props/grid.ts`, `src/types/props/shared.ts`, `src/hooks/handlers/useDragEndHandler.ts`, and `src/integrations/gesture-handler/index.ts` for exact API and adapter behavior.
- [RNGH installation guidance](https://docs.swmansion.com/react-native-gesture-handler/docs/fundamentals/installation): re-check platform setup against the pinned version during implementation.
- Repository setup: `README.md`, `.ruby-version`, `Gemfile`, `Gemfile.lock`, `android/gradle.properties`, and `ios/Podfile`; navigation evidence: installed `@react-navigation/stack/src/views/GestureHandlerNative.tsx` and `src/utils/gestureActivationCriteria.tsx`.
