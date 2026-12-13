-- Ticket #41: persist the generated audit-trail URL on the request so it
-- can be re-downloaded later (the column was written by generate-audit-trail
-- but never existed in any migration, so the update always failed).

ALTER TABLE public.signature_requests
  ADD COLUMN IF NOT EXISTS audit_trail_url TEXT;
