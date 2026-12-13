-- Seed data for the RLS assertions.
INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-1111-1111-111111111111', 'sender@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'recipient@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'stranger@example.com');

INSERT INTO public.documents (id, user_id, title, file_name, file_path, file_size, status) VALUES
  ('dddddddd-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111',
   'Contract for Signing', 'contract.pdf', 'sender/contract.pdf', 1024, 'sent');

INSERT INTO public.signature_requests (id, document_id, sender_id, title, message, status, expires_at) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001',
   'dddddddd-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111',
   'Contract for Signing', 'Please sign by Friday', 'sent', NULL),
  ('eeeeeeee-0000-0000-0000-000000000002',
   'dddddddd-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111',
   'Expired Request', NULL, 'expired', now() - interval '1 day');

-- A request whose sender watermarked at send time: recipients must read the
-- per-request copy (watermarked_file_path), not the shared original.
INSERT INTO public.signature_requests (id, document_id, sender_id, title, message, status, expires_at, watermarked_file_path) VALUES
  ('eeeeeeee-0000-0000-0000-000000000003',
   'dddddddd-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111',
   'Processed Request', NULL, 'sent', NULL,
   'watermarked/eeeeeeee-0000-0000-0000-000000000003.pdf');

INSERT INTO public.signature_recipients
  (id, signature_request_id, user_id, email, name, role, status, token) VALUES
  ('ffffffff-0000-0000-0000-000000000001',
   'eeeeeeee-0000-0000-0000-000000000001', NULL,
   'alice@example.com', 'Alice', 'signer', 'pending', 'tok-valid-1'),
  ('ffffffff-0000-0000-0000-000000000002',
   'eeeeeeee-0000-0000-0000-000000000001',
   '22222222-2222-2222-2222-222222222222',
   'bob@example.com', 'Bob', 'signer', 'sent', 'tok-valid-2'),
  ('ffffffff-0000-0000-0000-000000000003',
   'eeeeeeee-0000-0000-0000-000000000002', NULL,
   'carol@example.com', 'Carol', 'signer', 'pending', 'tok-expired'),
  ('ffffffff-0000-0000-0000-000000000004',
   'eeeeeeee-0000-0000-0000-000000000003', NULL,
   'dave@example.com', 'Dave', 'signer', 'pending', 'tok-processed');

-- Certificates fixtures (issue #50): an admin and one certificate attached to
-- the sender's document, for the certificates RLS assertions.
INSERT INTO auth.users (id, email) VALUES
  ('44444444-4444-4444-4444-444444444444', 'admin@example.com');

INSERT INTO public.user_roles (user_id, role) VALUES
  ('44444444-4444-4444-4444-444444444444', 'admin');

INSERT INTO public.certificates
  (id, document_id, certificate_data, hash_value, generated_at, expires_at, status, type) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001',
   'dddddddd-0000-0000-0000-000000000001',
   '{"documentTitle":"Contract for Signing"}',
   'seed-hash', now(), now() + interval '1 year', 'valid', 'standard');
