-- Create certificates table

CREATE TABLE public.certificates (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  signature_id uuid REFERENCES public.signatures(id) ON DELETE CASCADE,
  document_id uuid REFERENCES public.documents(id) ON DELETE CASCADE,
  certificate_data jsonb NOT NULL,
  hash_value text NOT NULL,
  generated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  status text DEFAULT 'valid'::text NOT NULL,
  CONSTRAINT certificates_status_check CHECK (status = ANY (ARRAY['valid'::text, 'revoked'::text, 'expired'::text])),
  -- Ensure either signature_id or document_id is provided, but not both
  CONSTRAINT certificates_one_reference_check CHECK ((signature_id IS NOT NULL AND document_id IS NULL) OR (signature_id IS NULL AND document_id IS NOT NULL))
);

-- Enable RLS
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;


-- Create RLS policies
-- Users can view certificates for their documents
CREATE POLICY "Users can view certificates for their documents" ON public.certificates
  FOR SELECT USING (
    (document_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.signature_requests
      WHERE signature_requests.document_id = certificates.document_id
        AND signature_requests.sender_id = auth.uid()
    )) OR 
    (signature_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.signatures
      JOIN public.signature_recipients ON signature_recipients.email = signatures.signer_email
      JOIN public.signature_requests ON signature_requests.id = signature_recipients.signature_request_id
      WHERE signatures.id = certificates.signature_id
        AND signature_requests.sender_id = auth.uid()
    ))
  );

-- Recipients can view certificates for documents they received
CREATE POLICY "Recipients can view certificates for received documents" ON public.certificates
  FOR SELECT USING (
    (document_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.signature_requests
      JOIN public.signature_recipients ON signature_recipients.signature_request_id = signature_requests.id
      WHERE signature_requests.document_id = certificates.document_id
        AND signature_recipients.email = auth.email()
    )) OR 
    (signature_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.signatures
      WHERE signatures.id = certificates.signature_id
        AND signatures.signer_email = auth.email()
    ))
  );

-- Admin can manage all certificates
-- (auth.has_role(text) is not a Supabase platform function — every fresh
-- install failed here until issue #50; the two-argument public.has_role is
-- the function this schema actually defines.)
CREATE POLICY "Admin can manage all certificates" ON public.certificates
  USING (public.has_role(auth.uid(), 'admin'));

-- Insert/update/delete policy for admins
CREATE POLICY "Admin full access to certificates" ON public.certificates
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));


-- Create indexes for better performance
CREATE INDEX idx_certificates_signature_id ON public.certificates USING btree (signature_id);
CREATE INDEX idx_certificates_document_id ON public.certificates USING btree (document_id);
CREATE INDEX idx_certificates_generated_at ON public.certificates USING btree (generated_at);
CREATE INDEX idx_certificates_status ON public.certificates USING btree (status);