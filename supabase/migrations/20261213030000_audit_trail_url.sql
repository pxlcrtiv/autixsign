-- Ticket #41: persist the generated audit-trail file on the request so it
-- can be re-downloaded later (the function wrote audit_trail_url to a
-- column that never existed, and uploaded to a bucket that never existed).
--
-- The bucket is PRIVATE: audit-trail PDFs contain names, emails and IPs.
-- Callers receive a short-lived signed URL; what we persist is the PATH —
-- the audit record of the latest generation (the export button regenerates
-- on demand rather than reading the file back).

ALTER TABLE public.signature_requests
  ADD COLUMN IF NOT EXISTS audit_trail_path TEXT;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'audit-trails',
  'audit-trails',
  false,
  52428800,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO NOTHING;
