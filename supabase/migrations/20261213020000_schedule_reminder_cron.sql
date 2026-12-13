-- Ticket #22: make expiration reminders actually run.
--
-- Two problems this fixes:
--   1. `last_reminder_sent` was read AND written by send-reminder but did
--      not exist in any migration — the PostgREST filter errored and the
--      scheduled path reported "No signature requests need reminders"
--      forever.
--   2. Nothing scheduled the endpoint. The repo now carries the schedule:
--      a daily pg_cron job POSTs to send-reminder/scheduled.
--
-- Secrets stay OUT of this repository: the job reads the shared CRON_SECRET
-- from Supabase Vault at runtime. Seed it ONCE (value must match the
-- CRON_SECRET platform secret the function reads):
--   SELECT vault.create_secret('<CRON_SECRET value>', 'cron_secret');
-- Runs are observable in cron.job_run_details plus the function's logs.

ALTER TABLE public.signature_requests
  ADD COLUMN IF NOT EXISTS last_reminder_sent TIMESTAMP WITH TIME ZONE;

-- pg_cron/pg_net ship with hosted Supabase. On a vanilla harness database
-- they are not even available as extensions, so skip by catalog lookup —
-- deliberately NOT by swallowing exceptions, so real failures (privileges,
-- typos) still surface instead of masquerading as "unavailable".
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    CREATE EXTENSION IF NOT EXISTS pg_net;
  ELSE
    RAISE NOTICE 'pg_cron/pg_net not available — reminder schedule skipped';
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    PERFORM cron.schedule(
      'send-reminder-daily',
      '0 9 * * *',
      $job$
      SELECT net.http_post(
        url := 'https://feqnsdprwngektudrgvv.supabase.co/functions/v1/send-reminder/scheduled',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || COALESCE(
            (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret'),
            ''
          )
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 30000
      );
      $job$
    );
    RAISE NOTICE 'send-reminder-daily scheduled: every day at 09:00 UTC';
  END IF;
END $$;
