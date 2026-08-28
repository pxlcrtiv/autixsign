# T3 — Align password strength policy

- **Goal:** Reconcile `checkPasswordStrength` (requires special char) with `passwordSchema` (no special char). Decide one policy and apply it to both.
- **Context:** Split-brain: a password can pass `passwordSchema` but fail `isStrong`, and vice-versa. Inconsistent security gate.
- **Seam:** `checkPasswordStrength` in `src/lib/security.ts`; `passwordSchema` in `src/lib/validation.ts`.
- **Blocking edges:** none.
- **Acceptance:** A documented policy constant drives both; tests cover the boundary.
- **Decision (ADR):** require special char for "strong" AND enforce it in schema (raise floor). See `docs/adr/0001-password-policy.md`.
