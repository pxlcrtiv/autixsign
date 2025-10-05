-- Create notification_settings table for user email preferences
CREATE TABLE public.notification_settings (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  email_on_signature_request BOOLEAN DEFAULT TRUE NOT NULL,
  email_on_signature_completion BOOLEAN DEFAULT TRUE NOT NULL,
  email_on_signature_decline BOOLEAN DEFAULT TRUE NOT NULL,
  email_on_document_expiry BOOLEAN DEFAULT TRUE NOT NULL,
  email_on_reminder BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Enable RLS for security
ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;

-- Create RLS policy to allow users to view and modify their own notification settings
CREATE POLICY "Users can view their own notification settings" ON public.notification_settings
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own notification settings" ON public.notification_settings
  FOR UPDATE
  USING (auth.uid() = user_id);

-- Create trigger to update the updated_at column
CREATE TRIGGER update_notification_settings_updated_at
  BEFORE UPDATE ON public.notification_settings
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Create index for better performance on user_id
CREATE INDEX idx_notification_settings_user_id ON public.notification_settings USING btree (user_id);

-- Create a function to get or create notification settings for a user
CREATE OR REPLACE FUNCTION public.get_or_create_notification_settings()
RETURNS SETOF public.notification_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_uuid UUID := auth.uid();
  settings_record public.notification_settings;
BEGIN
  -- Try to get existing settings
  SELECT * INTO settings_record
  FROM public.notification_settings
  WHERE user_id = user_uuid;
  
  -- If no settings exist, create them
  IF NOT FOUND THEN
    INSERT INTO public.notification_settings (user_id)
    VALUES (user_uuid)
    RETURNING * INTO settings_record;
  END IF;
  
  RETURN NEXT settings_record;
END;
$$;

-- Create a function to update notification settings
CREATE OR REPLACE FUNCTION public.update_notification_settings(
  p_email_on_signature_request BOOLEAN,
  p_email_on_signature_completion BOOLEAN,
  p_email_on_signature_decline BOOLEAN,
  p_email_on_document_expiry BOOLEAN,
  p_email_on_reminder BOOLEAN
)
RETURNS public.notification_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_uuid UUID := auth.uid();
  updated_record public.notification_settings;
BEGIN
  -- Ensure the user has notification settings
  PERFORM * FROM get_or_create_notification_settings();
  
  -- Update the settings
  UPDATE public.notification_settings
  SET
    email_on_signature_request = COALESCE(p_email_on_signature_request, email_on_signature_request),
    email_on_signature_completion = COALESCE(p_email_on_signature_completion, email_on_signature_completion),
    email_on_signature_decline = COALESCE(p_email_on_signature_decline, email_on_signature_decline),
    email_on_document_expiry = COALESCE(p_email_on_document_expiry, email_on_document_expiry),
    email_on_reminder = COALESCE(p_email_on_reminder, email_on_reminder),
    updated_at = NOW()
  WHERE user_id = user_uuid
  RETURNING * INTO updated_record;
  
  RETURN updated_record;
END;
$$;