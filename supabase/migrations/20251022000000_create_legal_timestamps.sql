-- Create legal_timestamps table for storing cryptographic timestamps
CREATE TABLE public.legal_timestamps (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE,
  signature_id UUID REFERENCES public.signatures(id) ON DELETE CASCADE,
  timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  hash_value TEXT NOT NULL,
  proof JSONB NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('document', 'signature')),
  status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'invalid', 'revoked')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Ensure that either document_id or signature_id is provided, but not both
ALTER TABLE public.legal_timestamps 
ADD CONSTRAINT check_document_or_signature_id 
CHECK (document_id IS NOT NULL OR signature_id IS NOT NULL),
ADD CONSTRAINT check_exclusive_document_signature_id 
CHECK (document_id IS NULL OR signature_id IS NULL);

-- Enable Row Level Security
ALTER TABLE public.legal_timestamps ENABLE ROW LEVEL SECURITY;

-- Create policies for legal_timestamps

-- Users can view timestamps for documents they own
CREATE POLICY "Users can view timestamps for their documents" 
ON public.legal_timestamps 
FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.documents 
  WHERE documents.id = legal_timestamps.document_id 
  AND documents.user_id = auth.uid()
));

-- Users can view timestamps for their signatures
CREATE POLICY "Users can view timestamps for their signatures" 
ON public.legal_timestamps 
FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.signatures 
  INNER JOIN public.documents ON signatures.document_id = documents.id
  WHERE signatures.id = legal_timestamps.signature_id 
  AND documents.user_id = auth.uid()
));

-- Users can view timestamps for documents they are a recipient of
CREATE POLICY "Recipients can view timestamps for documents they received" 
ON public.legal_timestamps 
FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.signature_requests 
  INNER JOIN public.signature_recipients ON signature_requests.id = signature_recipients.signature_request_id
  INNER JOIN public.documents ON signature_requests.document_id = documents.id
  WHERE documents.id = legal_timestamps.document_id 
  AND signature_recipients.user_id = auth.uid()
));

-- Users can view timestamps for signatures they created
CREATE POLICY "Signers can view timestamps for their signatures" 
ON public.legal_timestamps 
FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.signatures 
  WHERE signatures.id = legal_timestamps.signature_id 
  AND signatures.signer_email = auth.email()
));

-- Admin can manage all timestamps
CREATE POLICY "Admin can manage all timestamps" 
ON public.legal_timestamps 
FOR ALL 
USING (EXISTS (
  SELECT 1 FROM public.profiles 
  WHERE profiles.user_id = auth.uid() 
  AND profiles.role = 'admin'
));

-- Create index for better performance
CREATE INDEX idx_legal_timestamps_document_id ON public.legal_timestamps USING btree (document_id);
CREATE INDEX idx_legal_timestamps_signature_id ON public.legal_timestamps USING btree (signature_id);
CREATE INDEX idx_legal_timestamps_timestamp ON public.legal_timestamps USING btree (timestamp);