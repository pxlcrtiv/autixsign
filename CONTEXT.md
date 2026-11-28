# CONTEXT.md

Single source of context for this repository. This file replaces the old pile of implementation plans, audits, and status documents (removed Nov 2026).

## What this project is

**AutoSign** — a DocuSign-style electronic signature platform. Users upload documents, send them to recipients for signature (draw/type/upload), and track completion with audit trails, certificates, and legal timestamps.

## Tech stack

- **Frontend**: React + TypeScript + Vite, Tailwind CSS, shadcn/ui
- **Backend**: Supabase — Postgres (with RLS), Edge Functions (Deno), Storage
- **Auth**: Supabase Auth (JWT)
- **Email**: Resend
- **Billing**: Paystack (subscriptions)
- **Package manager**: Bun
- **Tests**: Vitest (unit), Playwright (e2e under `e2e/`)

## Layout

- `src/` — frontend (pages, components, services, lib)
- `supabase/functions/` — edge functions (send-signature-request, complete-signature, admin functions, …) with a `_shared/` folder for cross-function helpers
- `supabase/migrations/` — SQL migrations incl. RLS policies
- `e2e/` — Playwright flows
- `docs/agents/` — agent skill configuration (issue tracker, triage labels, domain-doc rules)

## Where work is tracked

GitHub issues in this repo (`gh issue list`). Outstanding work from the Nov 2026 code review lives in issues **#17–#26**, wired with blocking dependencies. All are labelled `ready-for-agent`.

## Known gaps (as of the Nov 2026 review)

The review found features claimed as done that are not actually wired up — details and fixes are in the issues above, not re-listed here:

- RLS recipient policies are too permissive (`USING (true)`) — forgeable signatures (#17)
- Several edge functions import a shared CORS module that doesn't exist (#18)
- Watermarking, completion emails, and expiration reminders are implemented but never triggered (#20, #21, #22)

Keep this section honest: update it when issues close; delete entries rather than letting them rot.
