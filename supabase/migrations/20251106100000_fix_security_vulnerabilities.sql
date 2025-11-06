-- Fix critical RLS policies to prevent IDOR vulnerabilities
-- Migration to address security vulnerabilities in signature_fields and signature_recipients tables

-- Fix signature_fields RLS policy to only allow recipient to update fields assigned to them
DROP POLICY IF EXISTS "Recipients can update field values" ON public.signature_fields;

CREATE POLICY "Recipients can update field values" ON public.signature_fields
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.signature_recipients 
      WHERE id = recipient_id AND user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.signature_recipients 
      WHERE id = recipient_id AND user_id = auth.uid()
    )
  );

-- Fix signature_recipients RLS policy to prevent unauthorized updates
DROP POLICY IF EXISTS "Recipients can update their own status" ON public.signature_recipients;

CREATE POLICY "Recipients can update their own status" ON public.signature_recipients
  FOR UPDATE
  USING (
    user_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.signature_requests sr
      WHERE sr.id = signature_request_id AND sr.sender_id = auth.uid()
    )
  )
  WITH CHECK (
    user_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.signature_requests sr
      WHERE sr.id = signature_request_id AND sr.sender_id = auth.uid()
    )
  );

-- Add missing location_data column to signature_recipients table
ALTER TABLE public.signature_recipients 
ADD COLUMN IF NOT EXISTS location_data JSONB;

-- Add comment to document the purpose of the location_data column
COMMENT ON COLUMN public.signature_recipients.location_data IS 'Geolocation data captured when recipient interacts with the document';