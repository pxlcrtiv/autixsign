# CONTEXT.md

Single source of context for this repository. This file replaces the old pile of implementation plans, audits, and status documents (removed Nov 2026).

**AutoSign** — a feature-complete electronic-signature platform and an aspiring **DocuSign competitor** with an AI-native, beyond-PDF roadmap. Users upload documents, send them to recipients for signature (draw/type/upload), and track completion with audit trails, certificates, and legal timestamps.

## Domain language

- **Document / Envelope** — a document sent for signature.
- **Recipient / Signer / Approver / CC** — roles on an envelope.
- **Signature Request** — the act of sending an envelope to recipients.
- **Audit trail** — immutable record of every envelope action.
- **Template** — reusable envelope definition.
- **Webhook / Callback** — external notification of signature events.
- **Rate limit / Session** — client-side UX guards (real enforcement is server-side).

## Tech stack

- **Frontend**: React + TypeScript + Vite, Tailwind CSS, shadcn/ui (Radix)
- **Backend**: Supabase — Postgres (with RLS), Edge Functions (Deno), Storage
- **Auth**: Supabase Auth (JWT)
- **Email**: Resend
- **Billing**: Paystack (NGN / African markets, subscriptions)
- **Package manager**: Bun (CI), npm works locally
- **Tests**: Vitest (unit), Playwright (e2e under `e2e/`, not yet wired — see gaps)

## Layout

- `src/` — frontend (pages, components, services, lib — `src/lib/*` is the testable pure-logic core)
- `supabase/functions/` — edge functions (send-signature-request, complete-signature, admin functions, …) with a `_shared/` folder for cross-function helpers
- `supabase/migrations/` — SQL migrations incl. RLS policies
- `scripts/rls-test.sh` — local RLS regression harness (throwaway Postgres + all migrations + assertions)
- `e2e/` — Playwright flows (dependency not yet installed)
- `docs/adr/` — architecture decisions; `docs/agents/` — agent skill config; `docs/research/` — market/positioning research

## Where work is tracked

GitHub issues in this repo (`gh issue list`). Outstanding work from the Nov 2026 code review lives in issues **#17–#26**, wired with blocking dependencies. All are labelled `ready-for-agent`.

## Feature status (reconciled against the code, Dec 2026)

**Works today**:

- Upload → send → sign via token link → complete, including per-request watermarks (#20), completion emails to every party (#21), the assembled fully-signed PDF offered as a download on the success screen (#33), audit logs, certificates, templates
- Expiration reminders: nudge policy unit-tested and scheduled daily via pg_cron (#22 — needs the one-time Vault seed documented in its migration)
- RLS hardening + token-validated signing RPCs (#17), shared edge-function CORS (#18), one framework/auth preamble (#19), and anonymous document preview through a token-validated signed URL (#42)
- Paystack billing and subscriptions; admin dashboards (users, documents, analytics, audit trail); user dashboard with filters, certificates, preview; audit-trail PDF export from the admin audit tab (#41)
- The unit-test suite + the RLS harness run in CI on every PR to `main`

Coverage note: the pure-logic core and the security policies are what the tests and harness cover; UI flows (billing, dashboards, the signing journey itself) are review-verified, not e2e-tested — see the deferred e2e entry below.

**Deferred — deliberately not wired, tracked with reasons:**

- Agreement-intelligence library has no UI (#37)
- Post-split refactors: oversized controller hooks, missing hook tests, duplicated CertificateModal (#39)
- Playwright e2e specs exist but are not runnable (no config/dependency, needs live credentials)

## Decisions

- **ADR-0001** — password floor: the signup gate and the strength meter derive from one `PASSWORD_POLICY` constant (`src/lib/policy.ts`).
- **ADR-0002** — signing recipients are reached only through token-validated RPCs (`get_signing_context` / `decline_signing`); anonymous clients never touch the table directly.
- **ADR-0003** — edge functions run on Deno std `serve` with one auth preamble (`_shared/auth.ts`); `Deno.env` everywhere; service-role key is the default for caller authentication.
- **ADR-0004** — watermarking writes per-request copies (`signature_requests.watermarked_file_path`); shared documents are never overwritten.
- **ADR-0005** — expiration reminders run on a daily pg_cron job that reads `CRON_SECRET` from Vault (seeded once, never committed); `reminderPolicy.shouldRemind` owns the nudge rules.
- **Migration-edit rule (#50, Dec 2026)** — a migration that fails aborts every later file, so a correctness bug in an applied migration must be fixed *in that file* (fresh installs never reach a forward fix) **and** mirrored by an idempotent forward migration for databases already past it. Precedent: `auth.has_role` + `signature_requests` shadowing fixes in `20251005*`/`20251022*`, mirrored by `20261213070000_rls_policy_forward_fixes.sql`.
- **Migration rename (#e2e, Dec 2026)** — `20251106100000_fix_security_vulnerabilities` → `20251106110000`: two files shared one `schema_migrations` version, so every fresh install aborted mid-apply. Rename only — content unchanged (idempotent SQL), application order preserved; no reachable environment recorded the old version (the hosted project is gone; the local stack failed on the collision).

## Known gaps

Single list, no duplication: **Feature status → Deferred** above is the authoritative list of open gaps (each with its issue). Every gap from the Nov 2026 code review is either fixed (issues #17–#26, closed) or lives there. Add an entry to Feature status first; this section stays a pointer.
