# T4 — Stabilize `getSecurityFingerprint`

- **Goal:** Fix `hash = hash & hash` no-op so the fingerprint is a stable, non-negative 32-bit hash.
- **Context:** Current code produces unstable/negative hashes; fingerprinting is unreliable for anomaly detection.
- **Seam:** `getSecurityFingerprint` in `src/lib/security.ts`.
- **Blocking edges:** none.
- **Acceptance:** Same input → same hex output across runs; output is a well-formed 32-bit hash.
