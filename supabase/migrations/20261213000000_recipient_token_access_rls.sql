-- Ticket #17: close the forge-a-signature hole in signature_recipients.
--
-- Before: "Public can view recipient by token" was USING (true) — any anon
-- client could SELECT every recipient row (leaking every signing token), and
-- the update path let an unauthenticated client mark any recipient signed.
--
-- After:
--   * anon can no longer SELECT or UPDATE the table directly;
--   * senders and authenticated recipients read rows through ordinary RLS;
--   * token holders go through SECURITY DEFINER functions that validate the
--     token inside the database (get_signing_context / decline_signing).

-- Helper: SECURITY DEFINER so recipient policies can ask who owns a request
-- without recursing into signature_requests' own policy (which reads this
-- table — a policy-to-policy cycle Postgres rejects as infinite recursion).
CREATE OR REPLACE FUNCTION public.request_sender_id(p_request_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT sender_id FROM public.signature_requests WHERE id = p_request_id
$$;

-- 1) Drop the wide-open SELECT policy.
DROP POLICY IF EXISTS "Public can view recipient by token" ON public.signature_recipients;

CREATE POLICY "Senders and recipients can view recipients"
  ON public.signature_recipients FOR SELECT
  USING (
    user_id = auth.uid()
    OR request_sender_id(signature_request_id) = auth.uid()
  );

-- 2) Tighten UPDATE: senders and recipients may update rows of their own
--    request, but NO authenticated client can write 'signed' — only the
--    complete-signature edge function (service role) may produce a signature.
--    Clients may move rows through pending/sent/viewed/declined only.
DROP POLICY IF EXISTS "Recipients can update their own status" ON public.signature_recipients;

CREATE POLICY "Recipients and senders can update recipient status"
  ON public.signature_recipients FOR UPDATE
  USING (
    user_id = auth.uid()
    OR request_sender_id(signature_request_id) = auth.uid()
  )
  WITH CHECK (
    (request_sender_id(signature_request_id) = auth.uid()
      OR user_id = auth.uid())
    AND status IN ('pending', 'sent', 'viewed', 'declined')
  );

-- 3) Token-validated read for the public signing page: returns exactly one
--    signing context (recipient + request + document) or NULL for an unknown
--    or expired token. No other row is ever reachable.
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
      'id', d.id, 'title', d.title, 'file_path', d.file_path
    )
  )
  FROM public.signature_recipients r
  JOIN public.signature_requests sr ON sr.id = r.signature_request_id
  JOIN public.documents d ON d.id = sr.document_id
  WHERE r.token = p_token
    AND (sr.expires_at IS NULL OR sr.expires_at > now())
$$;

-- 4) Token-validated decline — replaces the anon direct UPDATE the signing
--    page used to issue. Idempotent: only pending/sent/viewed rows decline.
--    Expiry matches get_signing_context: an expired request's token declines
--    nothing (one consistent token→recipient rule).
CREATE OR REPLACE FUNCTION public.decline_signing(p_token text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.signature_recipients r
  SET status = 'declined'
  WHERE token = p_token
    AND status IN ('pending', 'sent', 'viewed')
    AND EXISTS (
      SELECT 1 FROM public.signature_requests sr
      WHERE sr.id = r.signature_request_id
        AND (sr.expires_at IS NULL OR sr.expires_at > now())
    );
  RETURN FOUND;
END;
$$;
