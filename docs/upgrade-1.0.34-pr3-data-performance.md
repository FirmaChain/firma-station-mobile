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
