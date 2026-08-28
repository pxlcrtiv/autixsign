# T2 — Unify email normalization

- **Goal:** `security.sanitizeEmail` must match `validation.sanitizeEmail` (lowercase, trim, collapse internal whitespace).
- **Context:** Split behavior means `'  TEST@EXAMPLE.COM  '` normalizes differently in two modules → email mismatches vs DB/Auth.
- **Seam:** `security.sanitizeEmail` in `src/lib/security.ts`.
- **Blocking edges:** none.
- **Acceptance:** `security.sanitizeEmail('  TEST@EXAMPLE.COM  ')` === `'test@example.com'`; `security.test.ts` updated.
