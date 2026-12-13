
-- Create subscription_plans table
CREATE TABLE public.subscription_plans (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  description text,
  price numeric(10,2) NOT NULL,
  billing_period text NOT NULL CHECK (billing_period IN ('monthly', 'annual')),
  document_limit integer NOT NULL DEFAULT 0,
  features jsonb,
  status text DEFAULT 'active'::text NOT NULL,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;


-- Create payment_transactions table
CREATE TABLE public.payment_transactions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  subscription_plan_id uuid REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  amount numeric(10,2) NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  payment_method text,
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
  stripe_payment_intent_id text,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;


-- Create RLS policies for subscription_plans
-- Everyone can view active subscription plans
CREATE POLICY "Everyone can view active subscription plans" ON public.subscription_plans
  FOR SELECT USING (status = 'active');

-- Admin can manage all subscription plans
-- (auth.has_role(text) is not a Supabase platform function — issue #50; the
-- two-argument public.has_role is what this schema defines.)
CREATE POLICY "Admin can manage all subscription plans" ON public.subscription_plans
  USING (public.has_role(auth.uid(), 'admin'));

-- Admin full access to subscription plans
CREATE POLICY "Admin full access to subscription_plans" ON public.subscription_plans
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));


-- Create RLS policies for payment_transactions
-- Users can view their own payment transactions
CREATE POLICY "Users can view their own payment transactions" ON public.payment_transactions
  FOR SELECT USING (auth.uid() = user_id);

-- Users can create their own payment transactions
CREATE POLICY "Users can create payment transactions" ON public.payment_transactions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Admin can view all payment transactions
CREATE POLICY "Admin can view all payment transactions" ON public.payment_transactions
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));

-- Admin can update all payment transactions
CREATE POLICY "Admin can update payment transactions" ON public.payment_transactions
  FOR UPDATE USING (public.has_role(auth.uid(), 'admin'));


-- Create indexes for better performance
CREATE INDEX idx_subscription_plans_status ON public.subscription_plans USING btree (status);
CREATE INDEX idx_subscription_plans_billing_period ON public.subscription_plans USING btree (billing_period);

CREATE INDEX idx_payment_transactions_user_id ON public.payment_transactions USING btree (user_id);
CREATE INDEX idx_payment_transactions_subscription_plan_id ON public.payment_transactions USING btree (subscription_plan_id);
CREATE INDEX idx_payment_transactions_status ON public.payment_transactions USING btree (status);
CREATE INDEX idx_payment_transactions_created_at ON public.payment_transactions USING btree (created_at);