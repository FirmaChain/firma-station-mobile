# PR 2: Validation Foundation (S5)

- Parent release branch: `upgrade/1.0.34`
- Reference: [upgrade-1.0.34-performance-stability-review.md](./upgrade-1.0.34-performance-stability-review.md)
- Priority: **P1 (Release Blocker)**

## Scope

1. **ESLint Scope and Application Lint Cleanup**
   - Separate `/vendor/` lint scope from application source so legacy decryption code is not altered automatically.
   - Resolve the 69 application ESLint errors and prevent new warning growth.
   - Gradually enable `react-hooks/exhaustive-deps` after S2 dependency fixes.

2. **Package Scripts and CI Baseline**
   - Add `typecheck`, `lint`, and `test` scripts to `package.json`.
   - Add CI workflows (`.github/workflows/`) for typecheck, lint, unit tests, and native release build checks.

3. **Regression Test Suite**
   - Add automated tests for:
     - Notification title/body string normalization
     - Amount boundary values
     - Keystore v1 -> v2 migration and failure rollback (using existing ciphertext test vectors without weakening KDF or altering legacy decryption behavior)

## Verification

- `tsc --noEmit` and application ESLint pass with 0 errors.
- CI test suite runs and passes on all regression cases.

## Implementation Summary

- **Vendor exclusion.** `eslint.config.mjs` ignores `**/vendor/**` (along with `node_modules`, `android`, `ios`, `build`, and `dist`) so legacy decryption code is outside lint and is not rewritten by `eslint --fix`.
- **Staged `exhaustive-deps`.** `react-hooks/exhaustive-deps` stays off globally. It is `warn` only for the audited set: `src/hooks/common/hooks.tsx`, `src/hooks/wallet/hooks.tsx`, `src/hooks/assets/hooks.tsx`, `src/context/cwContext.tsx`, `src/organisms/home/index.tsx`, `src/organisms/wallet/assets/index.tsx`, and `src/organisms/wallet/wallet/index.tsx`.
- **Application lint errors.** 68 application ESLint errors were fixed. The warning baseline gate requires zero remaining errors.
- **Warning baseline.** `scripts/check-lint-baseline.mjs` (`yarn lint:check`) runs ESLint with JSON output and fails on any error, or when a `file::rule` warning count exceeds `scripts/lint-warning-baseline.json`.
- **Package scripts.** `typecheck` (`tsc --noEmit`), `lint`, `lint:fix`, `lint:check`, and `test` (`node --test __tests__/*.test.mjs`).
- **CI.** Intentionally omitted (this repository does not use GitHub Actions CI; validation runs locally via `package.json` scripts).
- **PR 2 regression test scope.** Notification title/body string normalization; amount boundary values; keystore v1 to v2 migration and failure rollback, using existing ciphertext vectors without weakening the KDF or changing legacy decryption behavior.
