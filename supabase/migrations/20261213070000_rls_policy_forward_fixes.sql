-- Issue #50 review: three policy fixes were written into already-applied
-- migrations (20251005*, 20251022*). Fresh installs get them from those
-- files; this forward migration brings EXISTING databases to the same
-- state. Every statement is idempotent (DROP POLICY IF EXISTS + CREATE).

-- 1) signature_requests SELECT policy: the recipient disjunct used a bare
--    `signature_request_id = id`, which binds to signature_recipients.id
--    (innermost scope) and never matched — recipients could not see their
--    own requests, which also blocked the certificates recipient policy's
--    join. Found by issue #50's certificates RLS assertions.
DROP POLICY IF EXISTS "Users can view their own signature requests" ON public.signature_requests;
CREATE POLICY "Users can view their own signature requests"
  ON public.signature_requests FOR SELECT
  USING (auth.uid() = sender_id OR auth.uid() IN (
    SELECT user_id FROM public.signature_recipients
    WHERE signature_request_id = signature_requests.id
  ));

-- 2) certificates admin policies: auth.has_role(text) is not a Supabase
--    platform function; public.has_role(uuid, app_role) is what this schema
--    defines. (Fresh installs would otherwise die at 20251022010000:61.)
DROP POLICY IF EXISTS "Admin can manage all certificates" ON public.certificates;
CREATE POLICY "Admin can manage all certificates" ON public.certificates
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admin full access to certificates" ON public.certificates;
CREATE POLICY "Admin full access to certificates" ON public.certificates
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 3) subscriptions/payments admin policies (same auth.has_role defect in
--    20251022020000).
DROP POLICY IF EXISTS "Admin can manage all subscription plans" ON public.subscription_plans;
CREATE POLICY "Admin can manage all subscription plans" ON public.subscription_plans
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admin full access to subscription_plans" ON public.subscription_plans;
CREATE POLICY "Admin full access to subscription_plans" ON public.subscription_plans
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admin can view all payment transactions" ON public.payment_transactions;
CREATE POLICY "Admin can view all payment transactions" ON public.payment_transactions
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admin can update payment transactions" ON public.payment_transactions;
CREATE POLICY "Admin can update payment transactions" ON public.payment_transactions
  FOR UPDATE USING (public.has_role(auth.uid(), 'admin'));
