-- Ticket #50: certificates.type — written by BOTH certificate writers
-- ('standard' in generate-certificate, 'enhanced' in enhanced-certificate)
-- and read by verifyCertificate (branches to enhanced verification) and the
-- admin modal, but the column existed in no migration, so every insert
-- violated the schema and every read saw NULL.

ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'standard'
  CHECK (type IN ('standard', 'enhanced'));

COMMENT ON COLUMN public.certificates.type IS
  'Certificate flavour: standard or enhanced (written by the generator that produced it).';
