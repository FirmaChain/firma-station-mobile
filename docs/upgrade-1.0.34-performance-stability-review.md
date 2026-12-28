# 1.0.34 Performance and Stability Review

## 1. Baseline and Scope

- Baseline: `origin/master` after completing `git fetch origin --prune`.
- Baseline commit: `80d15cef74a70b1f6e5d8d0a069b66218f974324`.
- Commit title: `Merge pull request #6 from FirmaChain/upgrade/v1.0.33`.
- Working branch: `upgrade/1.0.34`, newly created and checked out from the commit above.
- Scope: data fetching, retries, transaction processing, assets/NFTs, list rendering, cryptography, state persistence, and static analysis in the React Native app.
- This change adds review documentation only. Application code, dependencies, and version numbers remain unchanged. The existing untracked `tmp/` directory is preserved.
- CodeGraph was unavailable because its server could not recognize the project index; the review used direct source inspection instead.

**Interpretation:** Findings described as confirmed below were verified through source inspection or static analysis. Latency, memory usage, crash rates, and reproduction of conditional execution paths still require validation on physical devices. Priorities are P1 (review before release) and P2 (subsequent performance and resilience improvements).

## 2. Summary

| ID | Priority | Improvement | Evidence status |
| --- | --- | --- | --- |
| S1 | P1 | Correct async completion/error propagation and refresh lifecycles | Missing Promise returns/awaits confirmed |
| S2 | P1 | Prevent stale closures and outdated responses after wallet/network changes | Missing dependencies and request invalidation confirmed |
| S3 | P1 | Introduce explicit transaction terminal states and duplicate-execution protection | Empty-result-based rendering and nonterminating paths confirmed |
| S4 | P1 | Ensure history pagination and refresh consistency | Missing end/duplicate-request guards and append behavior confirmed |
| S5 | P1 | Restore automated validation baselines and add regression tests | Type/lint failures; no tracked tests found |
| P1 | P2 | Add bounded concurrency, partial success, and pagination to asset/NFT fetching | Unbounded fan-out, sequential fetching, and full ID retrieval confirmed |
| P2 | P2 | Enforce single-flight polling and suspend it in the background | Intervals do not wait for async completion |
| P3 | P2 | Virtualize long lists and stabilize validator calculations | Full-list map rendering and unstable array dependencies confirmed |
| P4 | P2 | Reduce JS thread blocking from synchronous PBKDF2 | Synchronous KDF calls confirmed; timing measurements required |
| S6 | P2 | Standardize amount precision and input validation | Number conversions for balances and validation gaps confirmed |
| S7 | P2 | Add persisted-state migration and render-error recovery | No explicit persist version/migrate or app ErrorBoundary found |

Prioritize preventing **mismatches between request completion and UI state**, **wallet/network data mixing**, and **indefinitely pending transactions**, then reduce request volume and rendering costs.

## 3. Detailed Findings

### S1. Correct Async Completion and Error Propagation — P1

**Evidence**

- `src/hooks/wallet/hooks.tsx:101-177`: `getHistoryByAddress` does not return its internal `.then().catch()` chain. `handleHistoryOffset` also does not return it, so `await handleHisotyPolling()` cannot wait for the actual history request to finish.
- The same `.catch()` rethrows errors, but callers do not receive the Promise. Consequently, the enclosing `Promise.all`/try-catch cannot detect history request failures.
- `src/components/parts/refreshScrollView.tsx:21-54`: `refreshFunc` is typed as `() => void`; `onRefresh` sets refreshing to false immediately after calling `refreshFunc()`.
- `src/organisms/history/index.tsx:46-51` also sets refreshing to false immediately after starting a fetch.
- `src/hooks/wallet/hooks.tsx:57-61` and `src/hooks/common/hooks.tsx:109-111` contain effects that invoke fallible async functions without handling their returned Promises.

**Impact:** Refreshes can appear complete prematurely, and retry counters can reset too early. Failures may produce unhandled rejections. Whether these terminate the app requires platform/runtime-specific reproduction.

**Recommendation:** Ensure all fetch functions return completion Promises, and handle errors at event/effect boundaries. Explicitly type refresh callbacks as `() => Promise<void>` or a synchronous/asynchronous union, and release refresh state using `await` and `finally`. Standardize success/failure contracts for fetch functions that currently swallow errors internally.

**Validation:** Delay history responses by five seconds or return HTTP 500. Verify that the spinner stays active until completion and that the caller handles each failure exactly once.

### S2. Isolate Data Across Wallet and Network Changes — P1

**Evidence**

- `src/hooks/common/hooks.tsx:32-47,85-107`: `getWalletJsonData` and `getMaintenanceData` use `network`, but their `useCallback` dependency arrays are `[]`.
- `src/hooks/wallet/hooks.tsx:57-61`: the balance effect omits `walletAddress` from its dependencies. The history initialization effect depends only on `[network]`.
- `src/hooks/assets/hooks.tsx:22-56,93-131`: asset-fetch callbacks use `address` without including it in their dependency arrays.
- These fetch paths do not compare the address/network at request start with the current values before applying responses.
- `eslint.config.mjs`: `react-hooks/exhaustive-deps` is disabled.

**Impact:** When components remain mounted across wallet/network switches, they may fetch data for the previous target, or a delayed response may overwrite the new target's state. Reproducibility depends on whether individual screens remount.

**Recommendation:** Correct dependencies and stabilize callbacks. Use at least `network + address` as the query key. Cancel requests with AbortController on changes/unmount, or ignore stale responses using a generation ID. Result-application guards remain possible even if the RPC SDK does not support cancellation. Explicitly clear previous data during transitions.

**Validation:** Delay a request for wallet A/MainNet, switch to wallet B/TestNet, and resolve responses in reverse order. Only B/TestNet data should remain.

### S3. Transaction State Machine and Duplicate-Execution Protection — P1

**Evidence: `src/organisms/transaction/index.tsx:63-90,231-259,300-353`**

- A null recovery-value result does not set an error or terminal state.
- If direct signing's `verifySign` returns false, `resultMessage` remains an empty string.
- The default branch for unsupported transaction types also exits without changing state.
- The UI distinguishes progress from results solely through `transactionResult.result !== ''`, so these paths can leave the progress screen visible indefinitely.
- Transactions execute in an effect triggered by recovery-value state changes, without an explicit in-flight/execution-ID guard. Actual duplicate broadcasts were not confirmed.

**Recommendation:** Separate rendering from result content using explicit states such as `idle → unlocking → signing → broadcasting → confirmed/failed/unknown`. Terminate null recovery values, verification failures, and unsupported types as failures, and prevent reentry for the same execution ID. Snapshot the network, address, and inputs at transaction start, then verify chain/account consistency immediately before signing.

Distinguish response loss from on-chain failure. After a broadcast timeout, provide an `unknown` recovery path that checks the result using the hash/sequence instead of immediately resending. Minimize the lifetime of recovery material rather than retaining it in React state. Complete memory erasure of JS strings cannot be guaranteed.

**Validation:** Test null recovery values, failed verification, unsupported types, remount/reentry, and connectivity loss immediately after broadcast. Every path should reach a recoverable state without automatically resending the same transaction.

### S4. History Pagination and Refresh Consistency — P1

**Evidence**

- `src/hooks/wallet/hooks.tsx:79-83`: the next page is calculated using an offset from React state, without an in-flight guard.
- `src/organisms/history/index.tsx:38-44`: another page is requested solely based on whether at least 30 entries have been loaded. There is no `hasMore` state tracking the final page or empty responses.
- `src/organisms/history/index.tsx:67-79`: when a list already exists, refresh results are appended to it. New transactions can therefore appear at the bottom rather than at the top.

**Recommendation:** Introduce `loading/hasMore/error` state and serialize requests. Commit the offset only after a successful page request. Refresh by replacing the first page and resetting the hash map; use deduplication and append only for subsequent pages. Prefer a stable server-provided cursor where available.

**Validation:** Test rapid scrolling, the final page, empty history, new transactions during refresh, out-of-order responses, and wallet changes. There should be no duplicate page requests or endless requests for empty pages.

### S5. Static Analysis and Regression Tests — P1

The following checks ran with local Node `v24.22.1` and the existing `node_modules`. Dependencies were not reinstalled, and the lockfile was not changed.

| Command | Result |
| --- | --- |
| `node_modules/.bin/tsc --noEmit --pretty false` | Failed: 5 diagnostics |
| `node_modules/.bin/eslint . --format json` | Failed: 289 files, 489 errors, 907 warnings |
| ESLint totals excluding `/vendor/` files | 279 files, 69 errors, 907 warnings |
| `git ls-files '*test*' '*spec*' '.github/*'` | No tracked files found |

Type error locations:

- `src/hooks/common/hooks.tsx:125,133`: missing initial arguments to `useRef()` (TS2554).
- `src/organisms/wallet/chainInfoBox.tsx:24`: comparison between `string | number` and number (TS2365).
- `src/services/notifications/index.ts:189,190`: notification title/body values of type `string | object` do not match the expected string type (TS2322).

`package.json` has no test/typecheck scripts. This is a repository-level automated validation gap; external CI operations were not verified. Of the lint errors, 420 belong to vendored code and should be managed separately from application errors. Do not automatically rewrite vendor code in ways that could alter legacy decryption behavior.

**Recommended order:** Fix type errors → define vendor lint scope → resolve application lint errors → prevent new warning growth → gradually enable `exhaustive-deps` → add typecheck/lint/unit/native release builds to CI.

Minimum regression coverage should include history Promise propagation, out-of-order wallet/network responses, single transaction execution, notification string normalization, amount boundary values, and v1→v2 keystore migration/failure rollback.

### P1. Asset/NFT Request Volume and Partial Failures — P2

**Evidence**

- `src/hooks/assets/hooks.tsx:31-49,103-124`: `Promise.all` fans out across contracts, with three or four parallel subqueries per contract. Refreshing 50 CW20 contracts logically creates 200 subcalls; the actual HTTP request count depends on the SDK implementation.
- A single contract failure rejects the entire `Promise.all`, preventing the whole list from updating. Optional metadata such as CW20 marketing information is grouped with required queries.
- `src/util/firma.tsx:1052-1065`: requests `getAllNftIdList` alongside the total NFT count.
- `src/hooks/dapps/hooks.tsx:233-279`: fetches NFT metadata sequentially without explicit timeouts, cancellation, or HTTP status validation. Per-item failure fallbacks already exist.

**Recommendation:** Start with a bounded concurrency queue of approximately four to eight tasks, then measure and tune it. Allow per-contract partial success and separate optional metadata failures through fallbacks. Cache static information with a TTL keyed by network/contract, and refresh balances separately. Lazy-load NFTs by owner/page rather than retrieving every NFT ID. Add timeouts, cancellation, response-size limits, and schema validation to metadata requests.

**Validation:** Compare request counts, maximum concurrency, time to first display, and memory with 1/20/50 contracts, 0/100/1,000 NFTs, and unresponsive metadata URIs. One contract failure must not prevent healthy contracts from being displayed.

### P2. Single-Flight Retries and Polling — P2

**Evidence:** `useInterval` in `src/hooks/common/hooks.tsx:132-158` runs subsequent ticks independently of async callback completion. `src/organisms/wallet/wallet/index.tsx:91-124` invokes `refreshStates` from both a retry interval and a focus effect, but the interval condition does not include focus/AppState.

**Impact:** Requests may overlap when latency exceeds the interval. Retry polling may continue after a screen loses focus if it remains mounted.

**Recommendation:** Schedule the next timeout after the previous execution completes, or use a shared in-flight guard. Run only when `focused && appState === active && online && unlocked`, and refresh once on return. Apply capped exponential backoff with jitter to read requests. Do not apply read-style automatic retries to signing/broadcasting.

**Validation:** Even with slow responses, each query key should have at most one concurrent execution. No new polling requests should start after backgrounding or locking.

### P3. Long-List Rendering and Validator Calculations — P2

**Evidence**

- `src/organisms/staking/parts/validator/validatorList.tsx:106-111`: renders all validators using `.map()` and uses array indexes as keys. Row identity is unstable during sorting.
- `src/hooks/staking/hooks.tsx:459-552`: runs `signingInfos.find()` for every validator. The fallback `[]` for `validatorsAvatarList` is recreated on each render and can retrigger effects depending on it. This fallback condition does not apply when a valid profileInfos array exists.

**Recommendation:** Review the surrounding scroll structure and migrate to a single FlatList/SectionList using `validatorAddress` as the key. Do not simply nest a FlatList inside a same-direction ScrollView. Index signing information once using a Map, and stabilize fallback arrays and avatar-array dependencies.

**Validation:** With 100/500 validators, measure JS/UI frame times during sorting/scrolling, mounted row counts, and repeated network requests.

### P4. UI Blocking Risk from Synchronous Cryptography — P2

**Evidence:** `src/util/keystoreV2.ts:22-26,49-61` uses `pbkdf2Sync` for encryption/decryption. The default is 100,000 iterations, and parsing permits up to 1,000,000. Even with a native implementation, a synchronous call occupies the calling JS execution flow until completion. Actual blocking duration was not measured.

**Recommendation:** Evaluate an asynchronous KDF supported by the installed quick-crypto version or a separate execution context. Preserve the format, iterations, AES-GCM authentication, and legacy decryption compatibility; do not weaken the KDF solely for performance. Prevent duplicate unlock requests and provide progress feedback.

**Validation:** Compare p50/p95 unlock, password-change, and migration times, plus the longest JS blocking interval, on lower-end Android/iOS devices. Existing ciphertext test vectors and failure rollback tests must also pass.

### S6. Amount Precision and Input Contracts — P2

**Evidence:** `src/util/common.tsx:23-25,70-83,90-91` and `src/util/firma.tsx:807-837` use Number for some balances/aggregations. Integers in base units exceeding `2^53-1` can lose precision. Although `convertAmountByDecimalToTx` benefits from string-based conversion, the function itself does not fully validate signs, exponential notation, nonnumeric input, or decimal ranges.

**Recommendation:** Retain base-unit values as strings/BigInt and format only for display. Validate inputs as normalized decimal strings, and use a consistent precision model for token decimals, fees, and maximum transfer amounts. Some paths already use strings, so this finding does not imply that all transfers are inaccurate.

**Validation:** Test `9007199254740993`, decimals 0/6/18, maximum balances, fee boundaries, `1e-7`, negative values, and empty strings. Valid amounts must round-trip exactly through base-unit conversion.

### S7. Persisted State and Render-Error Recovery — P2

**Evidence:** `src/redux/store.tsx` limits persistence to the storage slice, but does not explicitly configure version/migrate and disables serializableCheck entirely. No application ErrorBoundary was found in `App.tsx` or src.

**Recommendation:** Introduce a persisted-schema version with explicit migration/validation, defaults for missing fields, and fallbacks for corrupted data. Consider limiting serializableCheck exceptions to redux-persist-related actions. Use root/critical-screen ErrorBoundaries for render-error recovery, while handling async errors separately. Do not delete Keychain wallets during ordinary cache recovery.

**Validation:** Older storage versions, missing fields, parsing failures, and intentional render exceptions should recover without restart loops.

## 4. Recommended Implementation Order

1. **Stability PR:** Address S1/S2/S3/S4 and type errors. Add failure/race-condition unit tests alongside the changes.
2. **Validation foundation PR:** Establish S5's CI/lint baselines and keystore/notification regression tests. Avoid large rewrites of existing security/migration code without tests.
3. **Data performance PR:** Add asset-fetch queues, partial success, caching, polling overlap prevention, and NFT pagination.
4. **UI/computation PR:** Implement validator virtualization/indexing, asynchronous KDFs, precision improvements, and persistence recovery.

Keep PRs independently reversible. Treat wallet storage-format and amount-processing changes as separate validation/review items.

## 5. Measurement and Release Checklist

- Compare before/after results using a Release build with Hermes on at least one lower-end Android device and one supported iPhone, using identical accounts/data. Do not judge performance improvements solely from Debug results.
- Record p50/p95 for cold start/rehydration completion, first wallet-data display, refresh completion, and unlock time.
- Record per-screen request counts/maximum concurrency, JS/UI frame times, JS/native memory, and memory trends after extended background/foreground cycles.
- Proposed initial criteria: concurrent executions per query key ≤1, duplicate broadcasts 0, outdated-network responses applied 0, and unhandled Promise rejections 0. Measure latency/memory baselines before setting device-specific budgets.
- Regression-test notification entry from cold start/foreground/background, biometric cancellation, deep links while locked, and transactions during network switching.
- Never include mnemonics/private keys/passwords or raw signing payloads in observability logs. Prefer error codes, durations, and non-identifying execution IDs.
- This review did not include native release builds, physical-device profiling, actual on-chain transfers, or dependency audits against external vulnerability databases. It therefore does not establish build compatibility, measured performance, or the presence/absence of vulnerabilities.

## 6. Reproduction Commands

```sh
git rev-parse origin/master
git branch --show-current
node --version
node_modules/.bin/tsc --noEmit --pretty false
node_modules/.bin/eslint . --format json
git ls-files '*test*' '*spec*' '.github/*'
```

Static analysis results reflect the dependencies already installed at review time. For reproducible CI, pin the project's specified Node/Yarn environment, run `yarn install --immutable`, and repeat the checks.
