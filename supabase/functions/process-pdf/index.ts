import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { PDFDocument, PDFFont, rgb } from 'pdf-lib';
import { readFile } from 'fs/promises';
import { join } from 'path';

// Initialize server and middleware
const app = new Hono();
app.use('*', cors());

// Initialize clients with environment variables
const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

const resend = new Resend(process.env.RESEND_API_KEY);

// Email template for completed documents
const completedEmailTemplate = ({
  recipientName,
  documentTitle,
  downloadLink,
  senderName,
  signatureCount
}: {
  recipientName: string;
  documentTitle: string;
  downloadLink: string;
  senderName: string;
  signatureCount: number;
}) => `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Document Fully Executed</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
        .container { background: #f9f9f9; border-radius: 8px; padding: 30px; }
        .header { background: linear-gradient(135deg, #10b981, #059669); color: white; padding: 20px; border-radius: 8px 8px 0 0; margin: -30px -30px 30px -30px; }
        .button { display: inline-block; background: #10b981; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 500; margin: 20px 0; }
        .button:hover { background: #059669; }
        .footer { margin-top: 30px; font-size: 14px; color: #666; text-align: center; }
        .highlight { font-weight: 600; color: #10b981; }
        .success-icon { font-size: 48px; color: #10b981; text-align: center; margin: 20px 0; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h2>Document Fully Executed</h2>
        </div>
        
        <div class="success-icon">✓</div>
        
        <p>Hi ${recipientName},</p>
        
        <p>Great news! The document <span class="highlight">"${documentTitle}"</span> has been fully executed with ${signatureCount} signature${signatureCount !== 1 ? 's' : ''}.</p>
        
        <p>You can download the completed document by clicking the button below:</p>
        
        <a href="${downloadLink}" class="button">Download Completed Document</a>
        
        <p>This document was requested by ${senderName} through AutoSign.</p>
        
        <div class="footer">
            <p>This email was sent automatically by AutoSign. Please do not reply to this message.</p>
        </div>
    </div>
</body>
</html>
`;

// Function to fetch a PDF file from Supabase Storage
async function fetchPdfFromStorage(bucket: string, path: string): Promise<Uint8Array> {
  const { data, error } = await supabase
    .storage
    .from(bucket)
    .download(path);

  if (error || !data) {
    throw new Error(`Failed to download file: ${error?.message || 'Unknown error'}`);
  }

  return new Uint8Array(await data.arrayBuffer());
}

// Function to upload a PDF file to Supabase Storage
async function uploadPdfToStorage(
  bucket: string,
  path: string,
  pdfBytes: Uint8Array
): Promise<string> {
  const { data, error } = await supabase
    .storage
    .from(bucket)
    .upload(path, pdfBytes, {
      contentType: 'application/pdf',
      upsert: true
    });

  if (error) {
    throw new Error(`Failed to upload file: ${error.message}`);
  }

  // Generate a public URL for the uploaded file
  const { data: { publicUrl } } = supabase
    .storage
    .from(bucket)
    .getPublicUrl(path);

  return publicUrl;
}

// Function to add signature to PDF
async function addSignatureToPdf(
  pdfBytes: Uint8Array,
  signatureImage: Uint8Array,
  fieldPosition: {
    x: number;
    y: number;
    width: number;
    height: number;
  }
): Promise<Uint8Array> {
  try {
    // Load the PDF document
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const pages = pdfDoc.getPages();
    
    // Assume we're working with the first page for now
    // In a real implementation, we would get the correct page
    const firstPage = pages[0];
    
    // Calculate position - need to convert from our coordinate system to PDF coordinates
    // PDF coordinates start from bottom-left
    const pageHeight = firstPage.getHeight();
    const pdfX = fieldPosition.x;
    const pdfY = pageHeight - fieldPosition.y - fieldPosition.height;
    
    // Embed the signature image
    const signatureImageObject = await pdfDoc.embedPng(signatureImage);
    
    // Draw the signature image on the PDF
    firstPage.drawImage(signatureImageObject, {
      x: pdfX,
      y: pdfY,
      width: fieldPosition.width,
      height: fieldPosition.height,
    });
    
    // Save the modified PDF
    const modifiedPdfBytes = await pdfDoc.save();
    
    return modifiedPdfBytes;
  } catch (error) {
    console.error('Error adding signature to PDF:', error);
    throw new Error('Failed to process PDF document');
  }
}

// Main API endpoint to process PDFs
app.post('/', async (c) => {
  try {
    // Parse request body
    const body = await c.req.json();
    const { signatureRequestId } = body;

    // Validate required parameters
    if (!signatureRequestId) {
      return c.json({ error: 'signatureRequestId is required' }, 400);
    }

    // Get signature request details
    const { data: signatureRequest, error: requestError } = await supabase
      .from('signature_requests')
      .select('id, title, document_path, sender_id, completed_at')
      .eq('id', signatureRequestId)
      .single();

    if (requestError || !signatureRequest) {
      console.error('Failed to fetch signature request:', requestError);
      return c.json({ error: 'Failed to fetch signature request' }, 404);
    }

    // Check if all recipients have signed
    const { data: allRecipients, error: allRecipientsError } = await supabase
      .from('signature_recipients')
      .select('id, signed_at, signature_image_path')
      .eq('signature_request_id', signatureRequestId);

    if (allRecipientsError || !allRecipients || allRecipients.length === 0) {
      console.error('Failed to fetch recipients:', allRecipientsError);
      return c.json({ error: 'Failed to fetch recipients' }, 500);
    }

    // Check if there are any unsigned recipients
    const unsignedRecipients = allRecipients.filter(r => !r.signed_at);
    if (unsignedRecipients.length > 0) {
      return c.json({
        error: `Cannot process PDF - ${unsignedRecipients.length} recipient(s) have not signed yet`,
        unsignedCount: unsignedRecipients.length
      }, 400);
    }

    // Get signature fields to know where to place signatures
    const { data: signatureFields, error: fieldsError } = await supabase
      .from('signature_fields')
      .select('id, x, y, width, height, page_number, recipient_index')
      .eq('signature_request_id', signatureRequestId);

    if (fieldsError) {
      console.error('Failed to fetch signature fields:', fieldsError);
      return c.json({ error: 'Failed to fetch signature fields' }, 500);
    }

    // If already completed, return existing document
    if (signatureRequest.completed_at) {
      // Check if there's already a completed document
      const { data: completedDoc, error: completedDocError } = await supabase
        .from('documents')
        .select('completed_document_url')
        .eq('signature_request_id', signatureRequestId)
        .single();

      if (!completedDocError && completedDoc?.completed_document_url) {
        return c.json({
          success: true,
          message: 'Document already processed',
          completedDocumentUrl: completedDoc.completed_document_url
        });
      }
    }

    try {
      // Fetch the original document
      const originalPdfBytes = await fetchPdfFromStorage(
        'documents',
        signatureRequest.document_path
      );

      let processedPdfBytes = originalPdfBytes;

      // Add each signature to the PDF
      for (let i = 0; i < allRecipients.length; i++) {
        const recipient = allRecipients[i];
        const field = signatureFields.find(f => f.recipient_index === i);

        if (recipient.signature_image_path && field) {
          try {
            // Fetch the signature image
            const signatureImageBytes = await fetchPdfFromStorage(
              'signatures',
              recipient.signature_image_path
            );

            // Add the signature to the PDF
            processedPdfBytes = await addSignatureToPdf(
              processedPdfBytes,
              signatureImageBytes,
              {
                x: field.x,
                y: field.y,
                width: field.width,
                height: field.height
              }
            );

          } catch (signatureError) {
            console.error(`Error adding signature for recipient ${i}:`, signatureError);
            // Continue processing other signatures
          }
        }
      }

      // Upload the completed document
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const completedDocPath = `completed/${signatureRequestId}-${timestamp}.pdf`;
      
      const completedDocUrl = await uploadPdfToStorage(
        'documents',
        completedDocPath,
        processedPdfBytes
      );

      // Update the database with completion info
      const now = new Date().toISOString();
      
      // Update signature_requests table
      await supabase
        .from('signature_requests')
        .update({
          status: 'completed',
          completed_at: now
        })
        .eq('id', signatureRequestId);

      // Update or create document record
      const { data: existingDoc } = await supabase
        .from('documents')
        .select('id')
        .eq('signature_request_id', signatureRequestId)
        .single();

      if (existingDoc) {
        await supabase
          .from('documents')
          .update({
            completed_document_url: completedDocUrl,
            completed_at: now
          })
          .eq('id', existingDoc.id);
      } else {
        await supabase
          .from('documents')
          .insert({
            signature_request_id: signatureRequestId,
            original_document_url: signatureRequest.document_path,
            completed_document_url: completedDocUrl,
            completed_at: now
          });
      }

      // Get sender details
      const { data: sender, error: senderError } = await supabase
        .from('users')
        .select('full_name, email')
        .eq('id', signatureRequest.sender_id)
        .single();

      if (!senderError && sender) {
        // Send completion emails to all recipients and the sender
        const allEmails = [...new Set(allRecipients.map(r => r.email).concat([sender.email]))];
        
        for (const email of allEmails) {
          try {
            const isSender = email === sender.email;
            const recipientName = isSender ? sender.full_name || 'Sender' : 'Recipient';
            
            await resend.emails.send({
              from: `AutoSign <${process.env.EMAIL_FROM}>`,
              to: email,
              subject: `Document Completed: ${signatureRequest.title}`,
              html: completedEmailTemplate({
                recipientName,
                documentTitle: signatureRequest.title,
                downloadLink: completedDocUrl,
                senderName: sender.full_name || 'AutoSign',
                signatureCount: allRecipients.length
              })
            });
          } catch (emailError) {
            console.error(`Failed to send completion email to ${email}:`, emailError);
            // Continue sending to other recipients
          }
        }
      }

      // Log completion in audit logs
      await supabase.from('audit_logs').insert({
        action: 'document_processed',
        entity_type: 'signature_request',
        entity_id: signatureRequestId,
        user_id: signatureRequest.sender_id,
        details: JSON.stringify({
          recipientCount: allRecipients.length,
          completedDocumentPath
        })
      });

      return c.json({
        success: true,
        message: 'Document processed successfully',
        completedDocumentUrl: completedDocUrl,
        recipientCount: allRecipients.length
      });

    } catch (pdfProcessingError) {
      console.error('Error processing PDF:', pdfProcessingError);
      return c.json({ error: 'Failed to process PDF document' }, 500);
    }

  } catch (error) {
    console.error('Error in process-pdf function:', error);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Health check endpoint
app.get('/health', (c) => {
  return c.json({ status: 'ok' });
});

export default serve(app);