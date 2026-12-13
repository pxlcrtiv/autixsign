# Spec: AutoSign Core-Logic Hardening + Innovation Direction

**Author:** Hermes (autonomous lead, per founder mandate)
**Date:** 2026-08-27
**Status:** Draft for implementation

## Goal

1. Make AutoSign's pure-logic core (validation, security, rate-limit, monitoring, fingerprinting) **correct, robust, and testable** so it can be marketed as enterprise-grade vs DocuSign.
2. Establish the AI-native, beyond-PDF product direction that differentiates AutoSign.

## Scope (this pass)

- Fix the already-RED test suite (XSS sanitization regression).
- Remove DOMPurify dependency on the server/Node path (no-op there today).
- Unify email normalization across modules.
- Align password policy between `checkPasswordStrength` and `passwordSchema`.
- Stabilize `getSecurityFingerprint`.
- Make `rateLimit.ts` import side-effect-free (no auto `setInterval`).
- Make `monitoring.ts` idempotent (single global listener set).
- Add stress tests that surface edge cases under load.

## Non-goals

- Rewriting Supabase schema / migrations.
- Building the AI features in this pass (research + spec only; implementation tracked separately).

## Acceptance

- `npm test:run` is GREEN with no skipped suites hanging.
- All sanitizers strip `<script>` and event-handler attributes in **both** jsdom and Node.
- `security.sanitizeEmail` and `validation.sanitizeEmail` produce identical output.
- A PR is opened per ticket; founder reviews before merge.

## Tickets (blocking edges)

See `issues/*.md`. Order: T1 → T2/T3 (parallel) → T4 → T5 → T6 → T7.
