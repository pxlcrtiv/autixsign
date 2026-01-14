# Document Watermarking Test Guide

This document outlines how to test the newly implemented document watermarking functionality.

## Testing Steps

1. **Navigate to the Send Document page**
   - Go to the dashboard and click "Send for Signature"

2. **Select a document**
   - Choose a document from the dropdown menu

3. **Configure watermark settings**
   - Find the "Document Watermark" section
   - Toggle the switch to "On"
   - Enter custom watermark text (default is "Confidential - Draft")

4. **Complete the signature request**
   - Add recipient(s)
   - Fill out title and other required fields
   - Click "Send for Signature"

5. **Verify watermark application**
   - Once all recipients have signed, the document will be processed
   - The completed document should display the watermark text diagonally across all pages

## Expected Behavior
- Watermark text should appear light gray with 10% opacity
- Text should be rotated 45 degrees
- Text should be centered on each page
- Watermark should be applied before signatures are added
- Document processing should continue even if watermark application fails

## Technical Verification
To verify the implementation at the database level:

```sql
-- Check if watermark columns exist
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'documents' 
AND column_name IN ('watermark_enabled', 'watermark_text', 'watermark_type');

-- Check documents with watermark enabled
SELECT id, title, watermark_enabled, watermark_text 
FROM documents 
WHERE watermark_enabled = true;
```