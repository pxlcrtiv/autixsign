# T6 — Idempotent `monitoring.ts` global listeners

- **Goal:** Ensure global `error` / `unhandledrejection` listeners are registered at most once even if the module re-imports (HMR).
- **Context:** Module attaches listeners at import; on HMR/re-import duplicate listeners fire, double-logging and skewing error metrics.
- **Seam:** `src/lib/monitoring.ts` (bottom auto-init block).
- **Blocking edges:** none.
- **Acceptance:** Re-importing does not multiply listeners; guard via a module-level flag.
