# PR 4: UI, Computation, Precision, and Recovery (P3, P4, S6, S7)

- Parent release branch: `upgrade/1.0.34`
- Reference: [upgrade-1.0.34-performance-stability-review.md](./upgrade-1.0.34-performance-stability-review.md)
- Priority: **P2 (Performance & Resilience)**

## Scope

1. **P3 — Long-List Rendering and Validator Calculations**
   - Migrate validator rendering in `src/organisms/staking/parts/validator/validatorList.tsx` from `.map()` with array index keys to a single `FlatList` / `SectionList` keyed by `validatorAddress` (avoiding same-direction `ScrollView` nesting).
   - Index `signingInfos` once using a `Map` and stabilize `validatorsAvatarList` fallback arrays/dependencies in `src/hooks/staking/hooks.tsx`.

2. **P4 — Reduce JS Thread Blocking from Synchronous Cryptography**
   - Evaluate async KDF support in `react-native-quick-crypto` (or a separate execution context) for `src/util/keystoreV2.ts` while preserving format, iteration counts, AES-GCM authentication, and legacy decryption compatibility.
   - Prevent duplicate unlock requests and provide progress feedback.

3. **S6 — Amount Precision and Input Contracts**
   - Keep base-unit values as `string` / `BigInt` instead of `Number` in `src/util/common.tsx` and `src/util/firma.tsx`, formatting only for display.
   - Validate signs, exponential notation (`1e-7`), nonnumeric input, and decimal ranges in `convertAmountByDecimalToTx` and related helpers.

4. **S7 — Persisted State Migration and Render-Error Recovery**
   - Add explicit `version`, `migrate`, schema validation, missing-field defaults, and corruption fallbacks to Redux Persist in `src/redux/store.tsx`.
   - Narrow `serializableCheck` exceptions to redux-persist actions.
   - Add root and critical-screen `ErrorBoundary` components without deleting Keychain wallets during ordinary cache recovery.

## Verification

- Release build (Hermes) profiling on lower-end Android and iOS devices for JS/UI frame times (100/500 validators) and p50/p95 unlock/migration times.
- Unit tests for `9007199254740993`, decimals `0/6/18`, `1e-7`, negative values, empty strings, corrupted storage, and render-error recovery.
