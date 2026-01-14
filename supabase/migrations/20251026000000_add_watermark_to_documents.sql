-- Add watermark column to documents table
go

ALTER TABLE public.documents
ADD COLUMN watermark_enabled BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.documents
ADD COLUMN watermark_text TEXT;

ALTER TABLE public.documents
ADD COLUMN watermark_type TEXT CHECK (watermark_type IN ('text', 'image'));

go

-- Create indexes for better performance
CREATE INDEX idx_documents_watermark_enabled ON public.documents USING btree (watermark_enabled);