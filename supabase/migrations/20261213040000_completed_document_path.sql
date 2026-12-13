-- Ticket #33: record where the assembled (fully signed) PDF lives.
--
-- process-pdf used to write completed_document_url / original_document_url
-- to `documents` — columns that exist in no migration, on a table keyed the
-- wrong way round (documents has no signature_request_id) — so every write
-- failed silently and the assembled artifact was unreachable. The request
-- row owns its lifecycle: store the path here, serve it with a signed URL.

ALTER TABLE public.signature_requests
  ADD COLUMN IF NOT EXISTS completed_document_path TEXT;

COMMENT ON COLUMN public.signature_requests.completed_document_path IS
  'Assembled fully-signed PDF (written by process-pdf at completion); read back as a signed URL.';
