# T7 — Stress / fuzz tests for core logic

- **Goal:** Add stress tests that hammer the core modules with large/edge inputs to surface crashes, perf cliffs, and memory leaks.
- **Context:** "Stress test this app" mandate. Pure-logic core is the only part exercisable without a backend.
- **Seam:** new `src/lib/__tests__/stress.test.ts`.
- **Blocking edges:** T1–T6 (so the modules under test are the fixed versions).
- **Acceptance:** Tests run 10k+ iterations of sanitize/validate/rate-limit/fingerprint with adversarial inputs; assert no throw, no unbounded growth, deterministic results.
