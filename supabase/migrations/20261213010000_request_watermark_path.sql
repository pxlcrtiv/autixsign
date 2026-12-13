-- Ticket #20: per-request watermarked copies.
--
-- A watermark is chosen per send ("Confidential - Draft" toggle), but the
-- signing page and the completion assembler read the SHARED document —
-- overwriting it in place would leak one request's watermark into every
-- future send of the same document. Instead each watermark-enabled send
-- stores its own processed copy and records it here; readers resolve
-- COALESCE(watermarked_file_path, documents.file_path), so requests without
-- a watermark (and every existing row) keep reading the original untouched.

ALTER TABLE public.signature_requests
  ADD COLUMN IF NOT EXISTS watermarked_file_path TEXT;

COMMENT ON COLUMN public.signature_requests.watermarked_file_path IS
  'Watermarked copy of the document for this specific signature request; the signing context serves COALESCE(this, documents.file_path).';

-- Same contract as ADR-0002, with the per-request copy taking precedence.
CREATE OR REPLACE FUNCTION public.get_signing_context(p_token text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'recipient', jsonb_build_object(
      'id', r.id, 'name', r.name, 'email', r.email,
      'role', r.role, 'status', r.status,
      'signed_at', r.signed_at, 'viewed_at', r.viewed_at
    ),
    'request', jsonb_build_object(
      'id', sr.id, 'title', sr.title, 'message', sr.message,
      'sender_id', sr.sender_id, 'status', sr.status,
      'expires_at', sr.expires_at, 'created_at', sr.created_at
    ),
    'document', jsonb_build_object(
      'id', d.id, 'title', d.title,
      'file_path', COALESCE(sr.watermarked_file_path, d.file_path)
    )
  )
  FROM public.signature_recipients r
  JOIN public.signature_requests sr ON sr.id = r.signature_request_id
  JOIN public.documents d ON d.id = sr.document_id
  WHERE r.token = p_token
    AND (sr.expires_at IS NULL OR sr.expires_at > now())
$$;
