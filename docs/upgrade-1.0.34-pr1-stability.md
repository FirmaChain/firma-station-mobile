# PR 1: Stability (S1–S4 + Type Error Fixes)

- Parent release branch: `upgrade/1.0.34`
- Reference: [upgrade-1.0.34-performance-stability-review.md](./upgrade-1.0.34-performance-stability-review.md)
- Priority: **P1 (Release Blocker)**

## Scope

1. **S1 — Async Completion and Error Propagation**
   - Return internal `.then().catch()` Promises from `getHistoryByAddress` and `handleHistoryOffset` in `src/hooks/wallet/hooks.tsx`.
   - Type `refreshFunc` in `src/components/parts/refreshScrollView.tsx` as `() => Promise<void>` (or sync/async union) and release refreshing state with `await` / `finally`.
   - Fix premature `setRefreshing(false)` in `src/organisms/history/index.tsx`.
   - Handle returned Promises from fallible async calls inside effects in `src/hooks/wallet/hooks.tsx` and `src/hooks/common/hooks.tsx`.

2. **S2 — Isolate Data Across Wallet and Network Changes**
   - Restore missing `useCallback` / `useEffect` dependencies (`network`, `walletAddress`, `address`) in `src/hooks/common/hooks.tsx`, `src/hooks/wallet/hooks.tsx`, and `src/hooks/assets/hooks.tsx`.
   - Key requests by `network + address`, cancel in-flight requests via `AbortController` or ignore stale responses using a generation ID, and clear previous data on transitions.

3. **S3 — Transaction State Machine and Duplicate-Execution Protection**
   - Replace `transactionResult.result !== ''` rendering checks in `src/organisms/transaction/index.tsx` with explicit states (`idle -> unlocking -> signing -> broadcasting -> confirmed/failed/unknown`).
   - Terminate null recovery values, `verifySign` failures, and unsupported transaction types as failed states.
   - Add an execution-ID / in-flight guard to prevent duplicate broadcasts, snapshot/verify network and account before signing, and provide an `unknown` recovery path (hash/sequence check) on broadcast timeout.

4. **S4 — History Pagination and Refresh Consistency**
   - Add `loading` / `hasMore` / `error` state and serialize page requests in `src/hooks/wallet/hooks.tsx` and `src/organisms/history/index.tsx`.
   - Commit `offset` only after a successful page request.
   - Replace the first page and reset the hash map on refresh; deduplicate and append only on subsequent pages.

5. **TypeScript Diagnostics (from S5)**
   - `src/hooks/common/hooks.tsx:125,133`: provide initial arguments to `useRef()`.
   - `src/organisms/wallet/chainInfoBox.tsx:24`: resolve `string | number` comparison.
   - `src/services/notifications/index.ts:189,190`: normalize `string | object` notification title/body to `string`.

## Verification

- `node_modules/.bin/tsc --noEmit --pretty false` passes with 0 diagnostics.
- Unit tests cover history Promise propagation, out-of-order wallet/network responses, single transaction execution, nonterminating error paths, and pagination edge cases.

## Implementation Summary

Branch `upgrade/1.0.34-pr1-stability` changes 16 files under `src/` (`655 insertions, 531 deletions`):

`refreshScrollView.tsx`, `context/cwContext.tsx`, `hooks/assets/hooks.tsx`, `hooks/common/hooks.tsx`, `hooks/wallet/hooks.tsx`, `organisms/history/index.tsx`, `organisms/home/index.tsx`, `organisms/transaction/index.tsx`, `organisms/transaction/transactionResult.tsx`, `organisms/wallet/assets/cw20List.tsx`, `organisms/wallet/assets/cw721List.tsx`, `organisms/wallet/assets/index.tsx`, `organisms/wallet/chainInfoBox.tsx`, `organisms/wallet/wallet/index.tsx`, `services/notifications/index.ts`, `util/connectClient.ts`.

**TypeScript diagnostics (5).** `usePrevious` and `useInterval` in `hooks/common/hooks.tsx` now pass an initial value to `useRef` (TS2554). `chainInfoBox.tsx` compares a finite number instead of `string | number` (TS2365). `notifications/index.ts` normalizes title and body through `normalizeString` so both are `string` (TS2322).

**S1.** `refreshFunc` accepts `void | Promise<void>`. Pull-to-refresh awaits it, ignores overlapping pulls, and clears `refreshing` in `finally` only while mounted. History page requests return the in-flight Promise. Effects that call fallible async work use `void ...catch`. `connectClient` rethrows the original QR parse error.

**S2.** Balance, history, wallet JSON, chain info, maintenance, and CW20/CW721 loads key work by network and address, bump a generation on identity change, and ignore stale responses. Previous lists and versions are cleared on transition. CW context updates apply only when the caller’s query key still matches.

**S3.** Transaction UI uses `idle | unlocking | signing | broadcasting | confirmed | failed | unknown`. One route key runs once via an in-flight Promise and a module-level execution set. Network and account are checked against the snapshot before broadcast. Null recovery, `verifySign` failure, and unsupported types end as `failed`. A transport error after broadcast starts ends as `unknown`. `TransactionResult` renders from that status.

**S4.** History exposes `loading`, `hasMore`, and `error`, and serializes page requests (a refresh waits behind an active page). `offset` advances only after a successful response. Refresh replaces the list and clears the hash set; later pages append unique hashes. The history screen skips further pages when loading, refreshing, or `hasMore` is false, and offers a retry footer on error.
