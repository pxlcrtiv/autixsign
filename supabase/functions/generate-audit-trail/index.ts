import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.80.0';
import { PDFDocument, PDFFont, PDFFontFactory, PDFPage, rgb, StandardFonts } from 'npm:pdf-lib@1.17.1';
import { format } from 'npm:date-fns@3.6.0';
import { checkRateLimit, getClientIP, sendRateLimitResponse } from '../_shared/rateLimiter.ts';
import { resolveUserByToken } from "../_shared/auth.ts";
import { corsHeaders, corsHeadersWithMethods as corsPreflightHeaders, jsonResponse, securityHeaders } from "../_shared/cors.ts";

// Initialize Supabase client
const supabase = createClient(
  Deno.env.get('SUPABASE_URL') || '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
);

// Function to fetch a file from Supabase Storage
async function fetchFileFromStorage(bucket: string, path: string): Promise<Uint8Array> {
  const { data, error } = await supabase
    .storage
    .from(bucket)
    .download(path);

  if (error || !data) {
    throw new Error(`Failed to download file: ${error?.message || 'Unknown error'}`);
  }

  return new Uint8Array(await data.arrayBuffer());
}

// Function to upload a file to Supabase Storage
/** Signed-URL lifetime for audit-trail downloads (7 days). */
const SIGNED_URL_TTL_SECONDS = 7 * 24 * 3600;

async function uploadFileToStorage(
  bucket: string,
  path: string,
  fileBytes: Uint8Array,
  contentType: string
): Promise<string> {
  const { data, error } = await supabase
    .storage
    .from(bucket)
    .upload(path, fileBytes, {
      contentType,
      upsert: true
    });

  if (error) {
    throw new Error(`Failed to upload file: ${error.message}`);
  }

  // The bucket is private (audit trails contain PII) — hand back a
  // short-lived signed URL instead of a public one that would 403.
  const { data: signed, error: signError } = await supabase
    .storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (signError || !signed) {
    throw new Error(signError?.message ?? 'Could not create signed URL');
  }

  return signed.signedUrl;
}

// Function to format dates consistently
function formatDate(dateString: string): string {
  try {
    return format(new Date(dateString), 'MMMM d, yyyy h:mm:ss a');
  } catch {
    return dateString;
  }
}

// Shape of the data rendered into the audit trail PDF (mirrors the columns
// selected from signature_requests, profiles, signature_recipients and audit_logs)
interface AuditTrailRequestDetails {
  title: string | null;
  created_at: string | null;
  completed_at: string | null;
  status: string | null;
}

interface AuditTrailSenderDetails {
  id: string;
  full_name: string | null;
  email: string | null;
}

interface AuditTrailRecipientDetails {
  name: string | null;
  email: string | null;
  role: string | null;
  signed_at: string | null;
  ip_address: string | null;
}

interface AuditTrailLogDetails {
  action: string | null;
  user_id: string | null;
  ip_address: string | null;
  created_at: string | null;
}

// Main function to generate audit trail PDF
async function generateAuditTrailPdf(
  signatureRequestId: string,
  requestDetails: AuditTrailRequestDetails,
  senderDetails: AuditTrailSenderDetails | null,
  recipientDetails: AuditTrailRecipientDetails[],
  auditLogDetails: AuditTrailLogDetails[]
): Promise<Uint8Array> {
  try {
    // Create a new PDF document
    const pdfDoc = await PDFDocument.create();
    
    // Add a new page
    const page = pdfDoc.addPage([8.5 * 72, 11 * 72]); // Letter size
    
    // Define fonts
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    
    // Define font sizes and styles
    const headerFontSize = 18;
    const subHeaderFontSize = 14;
    const normalFontSize = 11;
    const smallFontSize = 10;
    
    // Define colors
    const headerColor = rgb(0.1, 0.1, 0.4); // Dark blue
    const textColor = rgb(0, 0, 0);
    const lightTextColor = rgb(0.5, 0.5, 0.5);
    const borderColor = rgb(0.8, 0.8, 0.8);
    
    // Function to draw text with consistent styling
    const drawText = (
      text: string, 
      x: number, 
      y: number, 
      fontSize: number, 
      fontType: PDFFont = font, 
      color: typeof textColor = textColor
    ) => {
      page.drawText(text, {
        x,
        y,
        size: fontSize,
        font: fontType,
        color
      });
      return y - fontSize - 2; // Return new Y position
    };
    
    // Function to draw a line
    const drawLine = (x1: number, y1: number, x2: number, y2: number) => {
      page.drawLine({
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
        thickness: 1,
        color: borderColor
      });
    };
    
    // Margins
    const marginLeft = 50;
    const marginRight = 50;
    const marginTop = 50;
    const marginBottom = 50;
    
    let currentY = page.getHeight() - marginTop;
    
    // Header
    currentY = drawText('Electronic Signature Audit Trail', marginLeft, currentY, headerFontSize, boldFont, headerColor);
    drawLine(marginLeft, currentY - 5, page.getWidth() - marginRight, currentY - 5);
    currentY -= 20;
    
    // Document Information Section
    currentY = drawText('Document Information', marginLeft, currentY, subHeaderFontSize, boldFont, headerColor);
    currentY -= 10;
    
    // Document details
    const docDetails = [
      { label: 'Document Title:', value: requestDetails.title || 'N/A' },
      { label: 'Document ID:', value: signatureRequestId },
      { label: 'Created Date:', value: requestDetails.created_at ? formatDate(requestDetails.created_at) : 'N/A' },
      { label: 'Completed Date:', value: requestDetails.completed_at ? formatDate(requestDetails.completed_at) : 'N/A' },
      { label: 'Status:', value: requestDetails.status || 'N/A' },
    ];
    
    const detailLabelWidth = 150;
    docDetails.forEach(detail => {
      page.drawText(detail.label, {
        x: marginLeft,
        y: currentY,
        size: normalFontSize,
        font: boldFont
      });
      currentY = drawText(detail.value, marginLeft + detailLabelWidth, currentY, normalFontSize);
    });
    
    currentY -= 20;
    
    // Sender Information Section
    if (senderDetails) {
      currentY = drawText('Sender Information', marginLeft, currentY, subHeaderFontSize, boldFont, headerColor);
      currentY -= 10;
      
      const senderInfo = [
        { label: 'Name:', value: senderDetails.full_name || 'N/A' },
        { label: 'Email:', value: senderDetails.email || 'N/A' },
        { label: 'User ID:', value: senderDetails.id || 'N/A' },
      ];
      
      senderInfo.forEach(info => {
        page.drawText(info.label, {
          x: marginLeft,
          y: currentY,
          size: normalFontSize,
          font: boldFont
        });
        currentY = drawText(info.value, marginLeft + detailLabelWidth, currentY, normalFontSize);
      });
      
      currentY -= 20;
    }
    
    // Recipients Section
    if (recipientDetails && recipientDetails.length > 0) {
      currentY = drawText('Recipient Information', marginLeft, currentY, subHeaderFontSize, boldFont, headerColor);
      currentY -= 10;
      
      recipientDetails.forEach((recipient, index) => {
        currentY = drawText(`Recipient ${index + 1}:`, marginLeft, currentY, normalFontSize, boldFont);
        currentY -= 5;
        
        const recipientInfo = [
          { label: 'Name:', value: recipient.name || 'N/A' },
          { label: 'Email:', value: recipient.email || 'N/A' },
          { label: 'Role:', value: recipient.role || 'Signer' },
          { label: 'Signed Date:', value: recipient.signed_at ? formatDate(recipient.signed_at) : 'Not signed' },
          { label: 'IP Address:', value: recipient.ip_address || 'N/A' },
        ];
        
        recipientInfo.forEach(info => {
          page.drawText(info.label, {
            x: marginLeft + 20,
            y: currentY,
            size: smallFontSize,
            font: boldFont
          });
          currentY = drawText(info.value, marginLeft + detailLabelWidth, currentY, smallFontSize);
        });
        
        currentY -= 10;
      });
      
      currentY -= 20;
    }
    
    // Audit Log Section
    if (auditLogDetails && auditLogDetails.length > 0) {
      currentY = drawText('Audit Log', marginLeft, currentY, subHeaderFontSize, boldFont, headerColor);
      currentY -= 10;
      
      // Sort audit logs by timestamp
      const sortedLogs = [...auditLogDetails].sort((a, b) => {
        const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
        return dateA - dateB;
      });
      
      // Draw table header
      const tableHeaderY = currentY;
      page.drawText('Timestamp', { x: marginLeft, y: tableHeaderY, size: smallFontSize, font: boldFont });
      page.drawText('Action', { x: marginLeft + 180, y: tableHeaderY, size: smallFontSize, font: boldFont });
      page.drawText('User/IP', { x: marginLeft + 320, y: tableHeaderY, size: smallFontSize, font: boldFont });
      currentY -= 10;
      drawLine(marginLeft, currentY, page.getWidth() - marginRight, currentY);
      currentY -= 5;
      
      // Draw log entries
      for (const log of sortedLogs) {
        // Check if we need a new page
        if (currentY < marginBottom + 50) {
          // Add a new page
          page.drawLine(marginLeft, marginBottom, page.getWidth() - marginRight, marginBottom);
          page.drawText('Electronic Signature Audit Trail (Continued)', marginLeft, marginBottom + 20, normalFontSize, boldFont, headerColor);
          
          page = pdfDoc.addPage([8.5 * 72, 11 * 72]);
          currentY = page.getHeight() - marginTop;
        }
        
        const timestamp = log.created_at ? formatDate(log.created_at) : 'N/A';
        const action = log.action || 'N/A';
        const userOrIp = log.user_id || log.ip_address || 'System';
        
        page.drawText(timestamp, { x: marginLeft, y: currentY, size: smallFontSize });
        page.drawText(action, { x: marginLeft + 180, y: currentY, size: smallFontSize });
        page.drawText(userOrIp, { x: marginLeft + 320, y: currentY, size: smallFontSize });
        
        currentY -= 12;
      }
    }
    
    // Footer
    page.drawLine(marginLeft, marginBottom, page.getWidth() - marginRight, marginBottom);
    page.drawText('This audit trail was automatically generated by AutoSign', marginLeft, marginBottom - 15, smallFontSize, font, lightTextColor);
    page.drawText(`Generated on: ${formatDate(new Date().toISOString())}`, page.getWidth() - marginRight - 200, marginBottom - 15, smallFontSize, font, lightTextColor);
    
    // Serialize the PDFDocument to bytes (a Uint8Array)
    const pdfBytes = await pdfDoc.save();
    
    return pdfBytes;
    
  } catch (error) {
    console.error('Error generating audit trail PDF:', error);
    throw new Error('Failed to generate audit trail PDF');
  }
}

// Verify user authorization
async function verifyUserAccessToAuditTrail(signatureRequestId: string, authHeader: string | null): Promise<{ authorized: boolean; userId?: string; isAdmin?: boolean }> {
  if (!authHeader) {
    return { authorized: false };
  }

  const authToken = authHeader.replace('Bearer ', '');
  
  // First check if it's a service role key
  if (authToken === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) {
    return { authorized: true, userId: 'service-role', isAdmin: true };
  }

  // Verify user token
  const user = await resolveUserByToken(authToken, supabase);
  if (!user) {
    return { authorized: false };
  }

  // Check if user is admin
  const { data: userRole } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('role', 'admin')
    .single();

  if (userRole) {
    return { authorized: true, userId: user.id, isAdmin: true };
  }

  // Check if user is the sender of the signature request
  const { data: signatureRequest } = await supabase
    .from('signature_requests')
    .select('sender_id')
    .eq('id', signatureRequestId)
    .single();

  if (signatureRequest && signatureRequest.sender_id === user.id) {
    return { authorized: true, userId: user.id, isAdmin: false };
  }

  // Check if user is a recipient of the signature request
  const { data: recipient } = await supabase
    .from('signature_recipients')
    .select('id')
    .eq('signature_request_id', signatureRequestId)
    .eq('user_id', user.id)
    .single();

  if (recipient) {
    return { authorized: true, userId: user.id, isAdmin: false };
  }

  return { authorized: false };
}

// Main API endpoint
const handleGenerateAuditTrail = async (req: Request): Promise<Response> => {
  try {
    // Check authorization
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Authorization header is required' }, 401);
    }

    // Verify user has access to this audit trail
    const authCheck = await verifyUserAccessToAuditTrail('', authHeader);
    if (!authCheck.authorized) {
      return jsonResponse({ error: 'Unauthorized access to audit trail' }, 403);
    }

    // Rate limiting (10 requests per minute per user)
    const userId = authCheck.userId || 'anonymous';
    const rateLimitResult = await checkRateLimit(userId, 10, 60);
    
    if (!rateLimitResult.allowed) {
      return jsonResponse({ 
        error: 'Rate limit exceeded',
        retryAfter: Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)
      }, 429);
    }

    // Parse request body
    const body = await req.json();
    const { signatureRequestId } = body;

    // Validate required parameters
    if (!signatureRequestId) {
      return jsonResponse({ error: 'signatureRequestId is required' }, 400);
    }

    // Re-verify user has access to this specific audit trail
    const specificAuthCheck = await verifyUserAccessToAuditTrail(signatureRequestId, authHeader);
    if (!specificAuthCheck.authorized) {
      return jsonResponse({ error: 'Unauthorized access to audit trail' }, 403);
    }

    // Get signature request details
    const { data: signatureRequest, error: requestError } = await supabase
      .from('signature_requests')
      .select('id, title, created_at, completed_at, status, sender_id, message')
      .eq('id', signatureRequestId)
      .single();

    if (requestError || !signatureRequest) {
      console.error('Failed to fetch signature request:', requestError);
      return jsonResponse({ error: 'Failed to fetch signature request' }, 404);
    }

    // Get sender details
    const { data: senderRow, error: senderError } = await supabase
      .from('profiles')
      .select('user_id, full_name, email')
      .eq('user_id', signatureRequest.sender_id)
      .single();
    // PostgREST select has no AS-aliasing — map the row explicitly.
    const sender = senderRow
      ? { id: senderRow.user_id, full_name: senderRow.full_name, email: senderRow.email }
      : null;

    if (senderError && !sender) {
      console.error('Failed to fetch sender details:', senderError);
      // Continue without sender details
    }

    // Get recipient details
    const { data: recipients, error: recipientsError } = await supabase
      .from('signature_recipients')
      .select('id, name, email, role, signed_at, ip_address, token')
      .eq('signature_request_id', signatureRequestId);

    if (recipientsError && (!recipients || recipients.length === 0)) {
      console.error('Failed to fetch recipient details:', recipientsError);
      // Continue without recipient details
    }

    // Get audit logs
    const { data: auditLogs, error: auditLogsError } = await supabase
      .from('audit_logs')
      .select('id, action, user_id, ip_address, created_at, details')
      .eq('signature_request_id', signatureRequestId)
      .order('created_at', { ascending: true });

    if (auditLogsError && (!auditLogs || auditLogs.length === 0)) {
      console.error('Failed to fetch audit logs:', auditLogsError);
      // Continue without audit logs
    }

    try {
      // Generate the audit trail PDF
      const auditTrailPdfBytes = await generateAuditTrailPdf(
        signatureRequestId,
        signatureRequest,
        sender,
        recipients || [],
        auditLogs || []
      );

      // Upload the audit trail PDF to storage
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const auditTrailPath = `audit-trails/${signatureRequestId}-${timestamp}.pdf`;
      
      const auditTrailUrl = await uploadFileToStorage(
        'audit-trails',
        auditTrailPath,
        auditTrailPdfBytes,
        'application/pdf'
      );

      // Update the database with audit trail info
      await supabase
        .from('signature_requests')
        .update({
          audit_trail_path: auditTrailPath
        })
        .eq('id', signatureRequestId);

      // Log audit trail generation
      await supabase.from('audit_logs').insert({
        signature_request_id: signatureRequestId,
        action: 'audit_trail_generated',
        // 'service-role' is not an auth.users id — never FK a fake value.
        user_id:
          specificAuthCheck.userId && specificAuthCheck.userId !== 'service-role'
            ? specificAuthCheck.userId
            : null,
        details: JSON.stringify({ auditTrailPath })
      });

      // Add security headers
      const securityHeaders = {
        'Content-Security-Policy': "default-src 'self'",
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-XSS-Protection': '1; mode=block',
        'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      };

      return jsonResponse({
        success: true,
        message: 'Audit trail generated successfully',
        auditTrailUrl
      }, 200, securityHeaders);

    } catch (pdfError) {
      console.error('Error generating audit trail:', pdfError);
      return jsonResponse({ error: 'Failed to generate audit trail' }, 500);
    }

  } catch (error) {
    console.error('Error in generate-audit-trail function:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
};

// Health check endpoint
const handleHealth = (): Response =>
  jsonResponse({ status: 'ok' }, 200, securityHeaders);

serve(async (req) => {
  const { pathname } = new URL(req.url);

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsPreflightHeaders });
  }
  if (req.method === 'GET' && pathname === '/health') {
    return handleHealth();
  }
  if (req.method === 'POST' && pathname === '/') {
    return handleGenerateAuditTrail(req);
  }
  return jsonResponse({ error: 'Not found' }, 404);
});