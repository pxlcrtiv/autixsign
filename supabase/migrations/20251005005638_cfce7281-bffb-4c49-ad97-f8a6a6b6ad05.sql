-- Create app_role enum only if it doesn't exist
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'user');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Create user_roles table (separate from profiles for security)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL DEFAULT 'user',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Security definer function to check roles (prevents RLS recursion)
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- RLS policies for user_roles
DROP POLICY IF EXISTS "Users can view their own roles" ON public.user_roles;
CREATE POLICY "Users can view their own roles"
  ON public.user_roles FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view all roles" ON public.user_roles;
CREATE POLICY "Admins can view all roles"
  ON public.user_roles FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;
CREATE POLICY "Admins can insert roles"
  ON public.user_roles FOR INSERT
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
CREATE POLICY "Admins can update roles"
  ON public.user_roles FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin'));

-- Create signature_requests table
CREATE TABLE IF NOT EXISTS public.signature_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE NOT NULL,
  sender_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'viewed', 'completed', 'declined', 'expired', 'voided')),
  expires_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.signature_requests ENABLE ROW LEVEL SECURITY;

-- Create signature_recipients table
CREATE TABLE IF NOT EXISTS public.signature_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signature_request_id UUID REFERENCES public.signature_requests(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'signer' CHECK (role IN ('signer', 'approver', 'cc')),
  order_index INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'viewed', 'signed', 'declined')),
  token TEXT UNIQUE NOT NULL,
  signed_at TIMESTAMP WITH TIME ZONE,
  viewed_at TIMESTAMP WITH TIME ZONE,
  ip_address TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.signature_recipients ENABLE ROW LEVEL SECURITY;

-- RLS policies for signature_requests
DROP POLICY IF EXISTS "Users can view their own signature requests" ON public.signature_requests;
CREATE POLICY "Users can view their own signature requests"
  ON public.signature_requests FOR SELECT
  USING (auth.uid() = sender_id OR auth.uid() IN (
    -- qualification is load-bearing: bare `id` resolves to
    -- signature_recipients.id (innermost scope), which made this disjunct
    -- never match and blocked recipients from their own requests (found by
    -- issue #50's certificates assertions).
    SELECT user_id FROM public.signature_recipients
    WHERE signature_request_id = signature_requests.id
  ));

DROP POLICY IF EXISTS "Users can create signature requests" ON public.signature_requests;
CREATE POLICY "Users can create signature requests"
  ON public.signature_requests FOR INSERT
  WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "Users can update their own signature requests" ON public.signature_requests;
CREATE POLICY "Users can update their own signature requests"
  ON public.signature_requests FOR UPDATE
  USING (auth.uid() = sender_id);

-- RLS policies for signature_recipients
DROP POLICY IF EXISTS "Public can view recipient by token" ON public.signature_recipients;
CREATE POLICY "Public can view recipient by token"
  ON public.signature_recipients FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can create recipients for their requests" ON public.signature_recipients;
CREATE POLICY "Users can create recipients for their requests"
  ON public.signature_recipients FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.signature_requests 
    WHERE id = signature_request_id AND sender_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Recipients can update their own status" ON public.signature_recipients;
CREATE POLICY "Recipients can update their own status"
  ON public.signature_recipients FOR UPDATE
  USING (true);

-- Create signature_fields table
CREATE TABLE IF NOT EXISTS public.signature_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signature_request_id UUID REFERENCES public.signature_requests(id) ON DELETE CASCADE NOT NULL,
  recipient_id UUID REFERENCES public.signature_recipients(id) ON DELETE CASCADE NOT NULL,
  field_type TEXT NOT NULL CHECK (field_type IN ('signature', 'initial', 'date', 'text', 'checkbox')),
  page_number INTEGER NOT NULL,
  x_position DECIMAL NOT NULL,
  y_position DECIMAL NOT NULL,
  width DECIMAL NOT NULL,
  height DECIMAL NOT NULL,
  is_required BOOLEAN NOT NULL DEFAULT true,
  value TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.signature_fields ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view fields for their requests" ON public.signature_fields;
CREATE POLICY "Users can view fields for their requests"
  ON public.signature_fields FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.signature_requests sr
    WHERE sr.id = signature_request_id AND (sr.sender_id = auth.uid() OR 
          auth.uid() IN (SELECT user_id FROM public.signature_recipients WHERE signature_request_id = sr.id))
  ));

DROP POLICY IF EXISTS "Users can create fields for their requests" ON public.signature_fields;
CREATE POLICY "Users can create fields for their requests"
  ON public.signature_fields FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.signature_requests 
    WHERE id = signature_request_id AND sender_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Recipients can update field values" ON public.signature_fields;
CREATE POLICY "Recipients can update field values"
  ON public.signature_fields FOR UPDATE
  USING (true);

-- Create audit_logs table
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signature_request_id UUID REFERENCES public.signature_requests(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view audit logs for their requests" ON public.audit_logs;
CREATE POLICY "Users can view audit logs for their requests"
  ON public.audit_logs FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.signature_requests 
    WHERE id = signature_request_id AND sender_id = auth.uid()
  ));

-- Create document_templates table
CREATE TABLE IF NOT EXISTS public.document_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE,
  fields JSONB NOT NULL DEFAULT '[]',
  is_public BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.document_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own templates" ON public.document_templates;
CREATE POLICY "Users can view their own templates"
  ON public.document_templates FOR SELECT
  USING (auth.uid() = user_id OR is_public = true);

DROP POLICY IF EXISTS "Users can create their own templates" ON public.document_templates;
CREATE POLICY "Users can create their own templates"
  ON public.document_templates FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own templates" ON public.document_templates;
CREATE POLICY "Users can update their own templates"
  ON public.document_templates FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own templates" ON public.document_templates;
CREATE POLICY "Users can delete their own templates"
  ON public.document_templates FOR DELETE
  USING (auth.uid() = user_id);

-- Create triggers for updated_at
DROP TRIGGER IF EXISTS update_signature_requests_updated_at ON public.signature_requests;
CREATE TRIGGER update_signature_requests_updated_at
  BEFORE UPDATE ON public.signature_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_document_templates_updated_at ON public.document_templates;
CREATE TRIGGER update_document_templates_updated_at
  BEFORE UPDATE ON public.document_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_signature_requests_sender ON public.signature_requests(sender_id);
CREATE INDEX IF NOT EXISTS idx_signature_requests_status ON public.signature_requests(status);
CREATE INDEX IF NOT EXISTS idx_signature_recipients_token ON public.signature_recipients(token);
CREATE INDEX IF NOT EXISTS idx_signature_recipients_email ON public.signature_recipients(email);
CREATE INDEX IF NOT EXISTS idx_audit_logs_request ON public.audit_logs(signature_request_id);