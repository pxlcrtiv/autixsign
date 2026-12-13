-- RLS assertions for ticket #17. Any failure raises; psql exits nonzero
-- with ON_ERROR_STOP=1. Run as a superuser; each block SET ROLEs itself.

-- A) anon cannot enumerate recipients (token leak closed)
SET ROLE anon;
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.signature_recipients;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL A: anon sees % recipient rows', n; END IF;
END $$;

-- B) anon cannot forge a signature via direct UPDATE
DO $$ DECLARE n integer; BEGIN
  UPDATE public.signature_recipients
     SET status = 'signed'
   WHERE id = 'ffffffff-0000-0000-0000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL B: anon updated % rows', n; END IF;
END $$;

-- C) anon cannot read signature_requests either
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.signature_requests;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL C: anon sees % requests', n; END IF;
END $$;

-- D) token holder gets exactly one signing context
DO $$ DECLARE ctx jsonb; BEGIN
  SELECT public.get_signing_context('tok-valid-1') INTO ctx;
  IF ctx IS NULL THEN RAISE EXCEPTION 'FAIL D: valid token returned null'; END IF;
  IF ctx->'request'->>'title' <> 'Contract for Signing' THEN
    RAISE EXCEPTION 'FAIL D: wrong title %', ctx->'request'->>'title';
  END IF;
  IF ctx->'document'->>'file_path' <> 'sender/contract.pdf' THEN
    RAISE EXCEPTION 'FAIL D: wrong file_path';
  END IF;
  IF ctx->'recipient'->>'name' <> 'Alice' THEN
    RAISE EXCEPTION 'FAIL D: wrong recipient';
  END IF;
END $$;

-- D2) a request watermarked at send time serves its PER-REQUEST copy (ticket #20)
DO $$ DECLARE ctx jsonb; BEGIN
  SELECT public.get_signing_context('tok-processed') INTO ctx;
  IF ctx IS NULL THEN RAISE EXCEPTION 'FAIL D2: processed token returned null'; END IF;
  IF ctx->'document'->>'file_path' <> 'watermarked/eeeeeeee-0000-0000-0000-000000000003.pdf' THEN
    RAISE EXCEPTION 'FAIL D2: expected per-request watermarked copy, got %',
      ctx->'document'->>'file_path';
  END IF;
END $$;

-- E) unknown token returns null
DO $$ DECLARE ctx jsonb; BEGIN
  SELECT public.get_signing_context('00000000-0000-0000-0000-000000000000') INTO ctx;
  IF ctx IS NOT NULL THEN RAISE EXCEPTION 'FAIL E: unknown token returned data'; END IF;
END $$;

-- F) expired request returns null
DO $$ DECLARE ctx jsonb; BEGIN
  SELECT public.get_signing_context('tok-expired') INTO ctx;
  IF ctx IS NOT NULL THEN RAISE EXCEPTION 'FAIL F: expired token returned data'; END IF;
END $$;

-- F2) expired request's token declines nothing (same expiry rule as the read)
DO $$ DECLARE ok boolean; BEGIN
  SELECT public.decline_signing('tok-expired') INTO ok;
  IF ok THEN RAISE EXCEPTION 'FAIL F2: expired token declined a row'; END IF;
END $$;

-- G) anon declines with the token (the legitimate public flow)
DO $$ DECLARE ok boolean; BEGIN
  SELECT public.decline_signing('tok-valid-1') INTO ok;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL G: decline returned false'; END IF;
END $$;

-- H) decline is idempotent (second call = false)
DO $$ DECLARE ok boolean; BEGIN
  SELECT public.decline_signing('tok-valid-1') INTO ok;
  IF ok THEN RAISE EXCEPTION 'FAIL H: second decline returned true'; END IF;
END $$;

RESET ROLE;

-- G2) verify the decline actually persisted (superuser read-back)
DO $$ DECLARE s text; BEGIN
  SELECT status INTO s FROM public.signature_recipients
   WHERE id = 'ffffffff-0000-0000-0000-000000000001';
  IF s <> 'declined' THEN RAISE EXCEPTION 'FAIL G2: status is %', s; END IF;
END $$;

-- I) a stranger sees no recipient rows
SET ROLE authenticated;
SET request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.signature_recipients;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL I: stranger sees % rows', n; END IF;
END $$;

-- J) the sender sees the recipients of their own request
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.signature_recipients
   WHERE signature_request_id = 'eeeeeeee-0000-0000-0000-000000000001';
  IF n <> 2 THEN RAISE EXCEPTION 'FAIL J: sender sees % rows', n; END IF;
END $$;

-- J2) even the SENDER cannot write 'signed' (only the service role can)
DO $$ DECLARE n integer; BEGIN
  BEGIN
    UPDATE public.signature_recipients
       SET status = 'signed'
     WHERE id = 'ffffffff-0000-0000-0000-000000000001';
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    n := 0;
  END;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL J2: sender wrote signed (% rows)', n; END IF;
END $$;

-- K) an authenticated recipient sees only their own row
SET request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.signature_recipients;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL K: recipient sees % rows', n; END IF;
END $$;

-- L) a recipient cannot set their own status to 'signed' (WITH CHECK raises
--    insufficient_privilege — the forge attempt is rejected outright)
DO $$ DECLARE n integer; BEGIN
  BEGIN
    UPDATE public.signature_recipients
       SET status = 'signed'
     WHERE id = 'ffffffff-0000-0000-0000-000000000002';
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    n := 0; -- RLS rejected the row: exactly what we want
  END;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL L: recipient self-marked signed (% rows)', n; END IF;
END $$;

-- M) a recipient CAN decline their own row
DO $$ DECLARE n integer; BEGIN
  UPDATE public.signature_recipients
     SET status = 'declined'
   WHERE id = 'ffffffff-0000-0000-0000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL M: recipient decline affected % rows', n; END IF;
END $$;

RESET ROLE;

-- N) the service role (the complete-signature edge function's identity) CAN
--    write 'signed' — the one legitimate signature path, modelled at the
--    database layer where the harness can reach it.
SET ROLE service_role;
DO $$ DECLARE n integer; BEGIN
  UPDATE public.signature_recipients
     SET status = 'signed'
   WHERE id = 'ffffffff-0000-0000-0000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL N: service role could not sign (% rows)', n; END IF;
END $$;

RESET ROLE;
RESET request.jwt.claim.sub;

\echo 'RLS assertions passed'

-- Certificates visibility (issue #50: the admin modal's RLS read path).

-- O) anon sees no certificates
SET ROLE anon;
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.certificates;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL O: anon sees % certificate rows', n; END IF;
END $$;

-- P) the sender sees the certificate on their own document
SET ROLE authenticated;
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.certificates;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL P: sender sees % certificate rows', n; END IF;
END $$;

-- Q) a recipient sees it too (matched by the email claim, per the policy)
SET request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
SET request.jwt.claim.email = 'bob@example.com';
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.certificates;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL Q: recipient sees % certificate rows', n; END IF;
END $$;
RESET request.jwt.claim.email;

-- R) a stranger sees none
SET request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.certificates;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL R: stranger sees % certificate rows', n; END IF;
END $$;

-- R2) an admin sees all certificates (the admin modal's read path)
SET request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM public.certificates;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL R2: admin sees % certificate rows', n; END IF;
END $$;

RESET ROLE;
RESET request.jwt.claim.sub;
