import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.80.0';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { checkRateLimit, getClientIP, sendRateLimitResponse } from '../_shared/rateLimiter.ts';
import { corsHeadersWithMethods as corsPreflightHeaders } from "../_shared/cors.ts";
import { resolveAssemblySource } from "../_shared/assemblyPolicy.ts";

// Initialize environment variables
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FUNCTION_SECRET = Deno.env.get('FUNCTION_SECRET')!;

// Initialize clients
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// Email template for completed documents

// Function to fetch a PDF file from Supabase Storage
/** Signed-URL lifetime for assembled-document downloads (7 days). */
const COMPLETED_URL_TTL_SECONDS = 7 * 24 * 3600;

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

  // Private bucket: hand back a signed URL, not a public one that 403s.
  const { data: signed, error: signError } = await supabase
    .storage
    .from(bucket)
    .createSignedUrl(path, COMPLETED_URL_TTL_SECONDS);

  if (signError || !signed) {
    throw new Error(signError?.message ?? 'Could not create signed URL');
  }

  return signed.signedUrl;
}

// Function to add signature to PDF
/** Decode a canvas dataURL (or bare base64) into image bytes. */
function decodeSignatureDataUrl(dataUrl: string): Uint8Array {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function addSignatureToPdf(
  pdfBytes: Uint8Array,
  signatureImage: Uint8Array,
  fieldPosition?: {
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

    // No placed field (signature_fields were never persisted — see the
    // follow-up issue): sign in the signature block, bottom-right.
    const position = fieldPosition ?? {
      x: firstPage.getWidth() - 180,
      y: firstPage.getHeight() - 90,
      width: 160,
      height: 50,
    };

    // PDF coordinates start from bottom-left
    const pageHeight = firstPage.getHeight();
    const pdfX = position.x;
    const pdfY = pageHeight - position.y - position.height;

    // Embed the signature image
    const signatureImageObject = await pdfDoc.embedPng(signatureImage);

    // Draw the signature image on the PDF
    firstPage.drawImage(signatureImageObject, {
      x: pdfX,
      y: pdfY,
      width: position.width,
      height: position.height,
    });
    
    // Save the modified PDF
    const modifiedPdfBytes = await pdfDoc.save();
    
    return modifiedPdfBytes;
  } catch (error) {
    console.error('Error adding signature to PDF:', error);
    throw new Error('Failed to process PDF document');
  }
}

// Function to add watermark to a PDF

// Authentication middleware
async function authenticateRequest(req: Request): Promise<boolean> {
  const authHeader = req.headers.get('Authorization');
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Unauthorized: Missing or invalid authorization header');
  }
  
  const token = authHeader.substring(7);
  
  if (token !== FUNCTION_SECRET) {
    throw new Error('Unauthorized: Invalid token');
  }
  
  return true;
}

serve(async (req: Request) => {

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsPreflightHeaders });
  }

  try {
    // 1. Authentication
    await authenticateRequest(req);
    
    // 2. Check request size (max 20MB)
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength) > 20 * 1024 * 1024) {
      return new Response(
        JSON.stringify({ error: 'Request too large. Maximum size is 20MB' }),
        { 
          status: 413,
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
        }
      );
    }
    
    // 3. Rate limiting (5 requests per minute per IP). Edge-to-edge callers
    // (complete-signature's assembly, completed-document rebuilds) send no
    // client IP and are already authenticated by FUNCTION_SECRET — they get
    // their own bucket instead of starving the shared 'unknown' 5/min that
    // every production completion used to queue behind (spec review of
    // #46 item 4: rebuilds could 429 behind real traffic).
    const ip = await getClientIP(req);
    const isEdgeInternal = ip === 'unknown';
    const rateLimitResult = await checkRateLimit(
      isEdgeInternal ? 'edge-internal' : ip,
      isEdgeInternal ? 60 : 5,
      60
    );

    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }
    
    // 4. Parse request body
    const body = await req.json();
    const { signatureRequestId } = body;

    // 5. Validate required parameters
    if (!signatureRequestId) {
      return new Response(JSON.stringify({ error: 'signatureRequestId is required' }), {
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
        status: 400
      });
    }

    // 6. Get signature request details
    const { data: signatureRequest, error: requestError } = await supabase
      .from('signature_requests')
      .select('id, title, sender_id, completed_at, document_id, watermarked_file_path, completed_document_path')
      .eq('id', signatureRequestId)
      .single();

    if (requestError || !signatureRequest) {
      console.error('Failed to fetch signature request:', requestError);
      return new Response(JSON.stringify({ error: 'Failed to fetch signature request' }), {
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
        status: 404
      });
    }

    // 7. Check if all recipients have signed
    const { data: allRecipients, error: allRecipientsError } = await supabase
      .from('signature_recipients')
      .select('id, signed_at, email, name, order_index')
      .eq('signature_request_id', signatureRequestId)
      .order('order_index', { ascending: true });

    if (allRecipientsError || !allRecipients || allRecipients.length === 0) {
      console.error('Failed to fetch recipients:', allRecipientsError);
      return new Response(JSON.stringify({ error: 'Failed to fetch recipients' }), {
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
        status: 500
      });
    }

    // 8. Check if there are any unsigned recipients
    const unsignedRecipients = allRecipients.filter(r => !r.signed_at);
    if (unsignedRecipients.length > 0) {
      return new Response(JSON.stringify({
        error: `Cannot process PDF - ${unsignedRecipients.length} recipient(s) have not signed yet`,
        unsignedCount: unsignedRecipients.length
      }), {
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
        status: 400
      });
    }

    // 9. Get signature fields to know where to place signatures
    const { data: signatureFields, error: fieldsError } = await supabase
      .from('signature_fields')
      .select('id, recipient_id, x_position, y_position, width, height, page_number')
      .eq('signature_request_id', signatureRequestId);

    if (fieldsError) {
      console.error('Failed to fetch signature fields:', fieldsError);
      return new Response(JSON.stringify({ error: 'Failed to fetch signature fields' }), {
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
        status: 500
      });
    }

    // 10. If this request's PDF was already assembled, return the stored copy
    // (complete-signature sets completed_at BEFORE calling us, so the stored
    // path — not completed_at — is the "already processed" marker).
    if (signatureRequest.completed_document_path) {
      const { data: existingSigned } = await supabase.storage
        .from('documents')
        .createSignedUrl(signatureRequest.completed_document_path, COMPLETED_URL_TTL_SECONDS);

      if (existingSigned?.signedUrl) {
        return new Response(JSON.stringify({
          success: true,
          message: 'Document already processed',
          completedDocumentUrl: existingSigned.signedUrl
        }), {
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
          status: 200
        });
      }
    }

    try {
      // 11. Fetch the source: the per-request watermarked copy signers saw
      // (ADR-0004), else the shared original. The executed artifact must
      // equal what was signed — assembly NEVER applies a watermark itself;
      // watermarking happens once, at send time (ticket #20).
      const { data: documentRow, error: documentError } = await supabase
        .from('documents')
        .select('file_path')
        .eq('id', signatureRequest.document_id)
        .single();

      if (documentError || !documentRow) {
        console.error('Failed to fetch document:', documentError);
        return new Response(JSON.stringify({ error: 'Failed to fetch document' }), {
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
          status: 500
        });
      }

      const { sourcePath } = resolveAssemblySource({
        watermarked_file_path: signatureRequest.watermarked_file_path,
        file_path: documentRow.file_path,
      });
      const originalPdfBytes = await fetchPdfFromStorage('documents', sourcePath);

      let processedPdfBytes = originalPdfBytes;

      // 13. Embed each signer's collected signature. The images live in the
      // `signatures` TABLE as base64 data URLs (complete-signature stores
      // them there) — the old code read a `signatures` STORAGE bucket and a
      // `signature_image_path` column, neither of which exists anywhere.
      const { data: storedSignatures, error: signaturesError } = await supabase
        .from('signatures')
        .select('signer_email, signature_data')
        .eq('document_id', signatureRequestId);

      if (signaturesError) {
        console.error('Failed to fetch stored signatures:', signaturesError);
      }

      for (const recipient of allRecipients) {
        const stored = storedSignatures?.find((s) => s.signer_email === recipient.email);
        if (!stored?.signature_data) continue;

        try {
          const signatureImageBytes = decodeSignatureDataUrl(stored.signature_data);
          // Only a signature field positions a signature — a text/date field
          // placed earlier must not steal the image's coordinates.
          const field = signatureFields.find(
            (f) => f.recipient_id === recipient.id && f.field_type === 'signature'
          );
          processedPdfBytes = await addSignatureToPdf(
            processedPdfBytes,
            signatureImageBytes,
            field
              ? {
                  x: field.x_position,
                  y: field.y_position,
                  width: field.width,
                  height: field.height,
                }
              : undefined // no placed field: signature block, bottom-right
          );
        } catch (signatureError) {
          console.error(`Error adding signature for ${recipient.email}:`, signatureError);
          // Continue processing other signatures
        }
      }

      // 14. Upload the completed document
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const completedDocPath = `completed/${signatureRequestId}-${timestamp}.pdf`;
      
      const completedDocUrl = await uploadPdfToStorage(
        'documents',
        completedDocPath,
        processedPdfBytes
      );

      // 15. Update the database with completion info
      
      // Record the assembled artifact on the REQUEST row. complete-signature
      // owns status/completed_at (it set them before calling us) and
      // `documents` has no signature_request_id — the old update/insert block
      // targeted columns and keys that exist in no migration and failed
      // silently on every run.
      const { error: pathUpdateError } = await supabase
        .from('signature_requests')
        .update({ completed_document_path: completedDocPath })
        .eq('id', signatureRequestId);
      if (pathUpdateError) {
        console.error('Failed to record completed document path:', pathUpdateError);
      }


      // 17. Log completion in audit logs
      await supabase.from('audit_logs').insert({
        signature_request_id: signatureRequestId,
        action: 'document_processed',
        user_id: signatureRequest.sender_id,
        ip_address: ip,
        details: JSON.stringify({
          recipientCount: allRecipients.length,
          completedDocPath
        })
      });

      return new Response(JSON.stringify({
        success: true,
        message: 'Document processed successfully',
        completedDocumentUrl: completedDocUrl,
        recipientCount: allRecipients.length
      }), {
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
        status: 200
      });

    } catch (pdfProcessingError) {
      console.error('Error processing PDF:', pdfProcessingError);
      return new Response(JSON.stringify({ error: 'Failed to process PDF document' }), {
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' },
        status: 500
      });
    }
  } catch (error) {
    console.error('Error processing PDF:', error);
    
    if (error.message.includes('Unauthorized')) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { 
          status: 401,
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
        }
      );
    }
    
    return new Response(
      JSON.stringify({ error: 'Failed to process PDF' }),
      { 
        status: 500,
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});