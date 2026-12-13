-- Ticket #33: reconcile `signatures` with how EVERY caller uses it.
--
-- complete-signature (the signing path) stores the SIGNATURE REQUEST id in
-- document_id and upserts on (signer_email, document_id); certificates and
-- assembly query it the same way. But the FK pointed at documents(id) (so
-- every insert violated it on a schema-faithful database) and no unique
-- index matched the upsert's onConflict (so the upsert errored too).
-- validate-signature embedded `documents(file_path)` directly off the row;
-- it now embeds through signature_requests.

ALTER TABLE public.signatures DROP CONSTRAINT IF EXISTS signatures_document_id_fkey;
ALTER TABLE public.signatures
  ADD CONSTRAINT signatures_document_id_fkey
  FOREIGN KEY (document_id) REFERENCES public.signature_requests(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS signatures_signer_request_unique
  ON public.signatures (signer_email, document_id);

COMMENT ON COLUMN public.signatures.document_id IS
  'Holds the signature_request id (historical name kept; every caller treats it as the request).';
