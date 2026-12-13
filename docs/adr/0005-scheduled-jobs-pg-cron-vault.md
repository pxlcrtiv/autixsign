# ADR 0005 — Scheduled jobs run via pg_cron and authenticate through Vault

**Status:** Accepted (2026-12-13)
**Context:** Signature requests approaching expiry must warn recipients, but nothing in the repository scheduled the reminder endpoint — the status docs claimed it done while the job sat idle. Supabase's CLI has no deploy-time schedule flag; scheduled work on the platform is expressed as `pg_cron` jobs in migrations. Any such job must call an authenticated endpoint, and secrets must never enter the repository.
**Decision:**
- **Schedule:** a migration creates `pg_cron` + `pg_net` (guarded by `pg_available_extensions`, so a vanilla harness database skips cleanly without swallowing real errors) and schedules `send-reminder-daily` — `net.http_post` to `send-reminder/scheduled` every day at 09:00 UTC. `cron.schedule` persists across migrations; future scheduled jobs follow this shape.
- **Secrets:** the job reads `CRON_SECRET` from Supabase Vault (`vault.decrypted_secrets`, seeded once by hand — never committed). The function side logs explicitly when `CRON_SECRET` is unset so a forgotten seed is loud, and failed invocations are visible in `cron.job_run_details` plus the function logs.
- **Rules:** nudge eligibility lives in `reminderPolicy.shouldRemind` (7-day window, no expiry = no nudge, 48h spam guard) — one tested source of truth; the handler's query only pre-filters.
**Consequences:** Deploying the schedule requires the one-time Vault seed documented in the migration and PR. Local/CI harnesses skip scheduling (catalog lookup) but still apply the `last_reminder_sent` column. Adding another scheduled job = new `cron.schedule` row + Vault-backed secret, not a new mechanism.
