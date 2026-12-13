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

## Decisions

- **ADR-0001** — password floor: the signup gate and the strength meter derive from one `PASSWORD_POLICY` constant (`src/lib/policy.ts`).
- **ADR-0002** — signing recipients are reached only through token-validated RPCs (`get_signing_context` / `decline_signing`); anonymous clients never touch the table directly.
- **ADR-0003** — edge functions run on Deno std `serve` with one auth preamble (`_shared/auth.ts`); `Deno.env` everywhere; service-role key is the default for caller authentication.
- **ADR-0004** — watermarking writes per-request copies (`signature_requests.watermarked_file_path`); shared documents are never overwritten.
- **ADR-0005** — expiration reminders run on a daily pg_cron job that reads `CRON_SECRET` from Vault (seeded once, never committed); `reminderPolicy.shouldRemind` owns the nudge rules.

## Known gaps (maintained here)

From the Nov 2026 review — details and fixes live in the issues, not re-listed here:


Still open after the security-hardening chain:

- `security.sanitizeEmail` and `validation.sanitizeEmail` are duplicated with different bodies — one must win.
- `get_signing_context` document preview: anon signers can't create storage signed URLs, so the preview falls back to "not available".

Keep this section honest: update it when issues close; delete entries rather than letting them rot.
