# AutoSign Context

A feature-complete electronic-signature platform and an aspiring **DocuSign competitor** with an AI-native, beyond-PDF roadmap.

## Domain language

- **Document / Envelope** — a document sent for signature.
- **Recipient / Signer / Approver / CC** — roles on an envelope.
- **Signature Request** — the act of sending an envelope to recipients.
- **Audit trail** — immutable record of every envelope action.
- **Template** — reusable envelope definition.
- **Webhook / Callback** — external notification of signature events.
- **Rate limit / Session** — client-side UX guards (real enforcement is server-side).

## Stack

- Frontend: React 18 + TypeScript + Vite + Tailwind + shadcn/ui (Radix).
- Backend: Supabase (Postgres, Auth, Storage, Edge Functions).
- Payments: Paystack (NGN / African markets).
- Email: Resend.
- Analytics: Sentry + Slack webhooks (optional).

## Known weak spots (maintained here)

1. `sanitizeInput` (validation.ts) delegates to DOMPurify, which is a **no-op in Node / Edge Functions** — `<script>` is NOT stripped server-side. Browser path also mangles allowed tags.
2. `security.sanitizeEmail` is inconsistent with `validation.sanitizeEmail` (whitespace/case).
3. Password policy split-brain: `checkPasswordStrength` requires a special char; `passwordSchema` does not.
4. `getSecurityFingerprint` uses `hash = hash & hash` (no-op) — unstable fingerprint.
5. `rateLimit.ts` starts an unstoppable `setInterval` at import — breaks `vitest` exit and leaks.
6. `monitoring.ts` attaches global error listeners at import — double-fire on re-import/HMR.

## Strategy direction (working doc)

Founder wants AutoSign positioned vs DocuSign on: (a) AI-native contract intelligence beyond signatures, (b) emerging-market-first (Paystack, local currency), (c) developer-first embedded signing. Research in `docs/research/`.
