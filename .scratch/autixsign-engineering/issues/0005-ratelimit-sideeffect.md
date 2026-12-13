# T5 — Make `rateLimit.ts` import side-effect free

- **Goal:** Remove the auto-started `setInterval(cleanup)` at module import; expose `startRateLimitCleanup()` to be called explicitly.
- **Context:** Importing the module starts an unstoppable timer that keeps `vitest` alive (suites hang) and leaks on HMR/re-import — a real defect under stress.
- **Seam:** `src/lib/rateLimit.ts` (module bottom + `startRateLimitCleanup` export).
- **Blocking edges:** none.
- **Acceptance:** Importing the module does not start a timer; existing rate-limit tests still pass; add a test asserting no open handles after import.
