# PR 3: Data Performance (P1–P2)

- Parent release branch: `upgrade/1.0.34`
- Reference: [upgrade-1.0.34-performance-stability-review.md](./upgrade-1.0.34-performance-stability-review.md)
- Priority: **P2 (Performance & Resilience)**

## Scope

1. **P1 — Asset/NFT Request Volume and Partial Failures**
   - Replace unbounded `Promise.all` fan-out in `src/hooks/assets/hooks.tsx` with a bounded concurrency queue (4–8 tasks, tuned after measurement).
   - Allow per-contract partial success and isolate optional metadata (e.g., CW20 marketing info) failures via fallbacks.
   - Cache static contract metadata with a TTL keyed by `network + contract`, refreshing balances separately.
   - Replace `getAllNftIdList` (`src/util/firma.tsx`) with owner/page-based lazy loading.
   - Add timeouts, cancellation, response-size limits, and schema validation to sequential NFT metadata fetches in `src/hooks/dapps/hooks.tsx`.

2. **P2 — Single-Flight Retries and Polling**
   - Update `useInterval` in `src/hooks/common/hooks.tsx` to schedule the next tick after async completion or enforce a shared in-flight guard.
   - Restrict polling in `src/organisms/wallet/wallet/index.tsx` to `focused && appState === 'active' && online && unlocked`, with a single refresh on return.
   - Apply capped exponential backoff with jitter to read requests only (never to signing/broadcasting).

## Verification

- Concurrent executions per query key <= 1.
- Benchmark request counts, max concurrency, time to first display, and memory with 1/20/50 contracts, 0/100/1,000 NFTs, and unresponsive metadata URIs.
- Confirm no new polling requests start after backgrounding or locking.

## Implementation Summary

- **Shared read utilities.** Added `src/util/readQueue.ts` (concurrency-6 read queue and 10-minute bounded TTL cache with in-flight miss deduplication), `src/util/safeMetadata.ts` (10s timeout, `AbortSignal` cancellation, `http`/`https`/`ipfs` URI normalization, HTTP status check, 1 MiB payload cap, runtime schema validation), and `src/util/readRetry.ts` (single-flight coalescer and read-only capped exponential backoff with full jitter and `Retry-After` support).
- **P1 (Asset/NFT performance & isolation).** Updated `src/hooks/assets/hooks.tsx`, `src/util/firma.tsx`, `src/context/cwContext.tsx`, `src/organisms/wallet/assets/cw721List.tsx`, and `src/hooks/dapps/hooks.tsx` to preserve per-contract partial results, isolate optional CW20 marketing failures with fallback logos, cache static CW20/CW721 metadata keyed by `network + contract` while refreshing balances separately, avoid `getAllNftIdList` for collection counts/thumbnails, deduplicate per-page CW721 IDs, and cancel in-flight metadata fetches on unmount or identity/contract changes.
- **P2 (Single-flight polling & lifecycle gating).** Updated `useInterval` in `src/hooks/common/hooks.tsx` to schedule the next tick only after async callback completion, updated polling callers to return refresh Promises, and wired single-flight coalescing plus `isFocused && appState === 'active' && connect && !lockStation` gating into Wallet, Governance, and Staking screens.
- **Verification.** `yarn typecheck`, `yarn lint:check`, and `yarn test` (66 tests across 14 suites, including 25 new tests in `__tests__/pr3-data-performance.test.mjs`) all pass with 0 errors.
