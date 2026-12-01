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
