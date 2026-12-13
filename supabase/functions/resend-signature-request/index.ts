import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from 'npm:resend@4';
import { corsHeaders, corsHeadersWithMethods as corsPreflightHeaders, jsonResponse } from "../_shared/cors.ts";
import { checkRateLimit, sendRateLimitResponse } from "../_shared/rateLimiter.ts";
import { resolveUserByToken } from "../_shared/auth.ts";

// Initialize clients (framework convention: Deno serve + Deno.env, ADR-0003)
const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL') || '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// The Resend constructor THROWS without a key — constructing at module
// scope killed the whole worker whenever RESEND_API_KEY was absent.
const resendKey = Deno.env.get('RESEND_API_KEY');
const resend = resendKey ? new Resend(resendKey) : null;

// Request body accepted by this endpoint
interface ResendSignatureRequestBody {
  requestId: string;
  recipientIds?: string[];
}

// Recipient row as selected from signature_recipients
interface RecipientRow {
  id: string;
  email: string;
  name: string | null;
  status: string;
  token: string | null;
}

// Validate request body
const validateRequest = (request: ResendSignatureRequestBody) => {
  const { requestId, recipientIds } = request;
  if (!requestId) {
    return { valid: false, error: 'Missing required field: requestId' };
  }
  return { valid: true };
};

// Generate new token for recipient
const generateNewToken = () => {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
};

// Resend signature request to recipients
const resendSignatureRequest = async (requestId: string, userId: string, recipientIds?: string[]) => {
  // First, check if the user owns this signature request
  const { data: request, error: requestError } = await supabaseAdmin
    .from('signature_requests')
    .select(`
      id, 
      title, 
      message, 
      sender_id,
      status,
      documents (file_path, title)
    `)
    .eq('id', requestId)
    .eq('sender_id', userId)
    .single();

  if (requestError) {
    throw new Error('Signature request not found or you do not have permission to resend it');
  }

  // Check if the request is still active
  if (request.status === 'completed' || request.status === 'voided') {
    throw new Error('This signature request is no longer active');
  }

  // Fetch recipients to resend to
  let recipientQuery = supabaseAdmin
    .from('signature_recipients')
    .select(`
      id, 
      email, 
      name, 
      status, 
      token
    `)
    .eq('signature_request_id', requestId)
    .not('status', 'eq', 'signed')
    .not('status', 'eq', 'declined')
    .not('status', 'eq', 'voided');

  // Filter by specific recipient IDs if provided
  if (recipientIds && recipientIds.length > 0) {
    recipientQuery = recipientQuery.in('id', recipientIds);
  }

  const { data: recipients, error: recipientsError } = await recipientQuery;

  if (recipientsError) {
    throw new Error('Failed to fetch recipients: ' + recipientsError.message);
  }

  if (!recipients || recipients.length === 0) {
    throw new Error('No recipients found to resend to');
  }

  // Generate new tokens and update recipients
  const updatedRecipients = await Promise.all(
    recipients.map(async (recipient: RecipientRow) => {
      const newToken = generateNewToken();
      const { error: updateError } = await supabaseAdmin
        .from('signature_recipients')
        .update({
          token: newToken,
          viewed_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', recipient.id);

      if (updateError) {
        console.error('Failed to update recipient:', updateError);
        throw new Error('Failed to update recipient');
      }

      return { ...recipient, token: newToken };
    })
  );

  // Send emails to updated recipients
  const emailPromises = updatedRecipients.map(async (recipient: RecipientRow) => {
    try {
      if (!resend) throw new Error('RESEND_API_KEY not set — email skipped');
      const signUrl = `${Deno.env.get('APP_URL') || 'http://localhost:3000'}/sign/${recipient.token}`;
      
      await resend.emails.send({
        from: 'AutoSign <onboarding@resend.dev>',
        to: recipient.email,
        subject: `Action Required: Sign ${request.title || 'Document'}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%); color: white; padding: 20px; border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; font-size: 24px;">Signature Request: ${request.title || 'Document'}</h1>
            </div>
            <div style="background: white; padding: 30px; border-radius: 0 0 8px 8px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
              <p style="margin-bottom: 20px;">Hello ${recipient.name || 'there'},</p>
              <p style="margin-bottom: 20px;">This is a reminder that you need to sign the document titled "${request.title || 'Document'}".</p>
              ${request.message ? `<p style="margin-bottom: 20px;">${request.message}</p>` : ''}
              <p style="margin-bottom: 30px;">Please click the button below to review and sign the document:</p>
              <a href="${signUrl}" style="display: inline-block; background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%); color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 500;">Sign Document</a>
              <p style="margin-top: 30px; font-size: 14px; color: #6b7280;">If you're having trouble clicking the button, copy and paste this link into your browser:</p>
              <p style="font-size: 14px; color: #6b7280;">${signUrl}</p>
              <p style="margin-top: 30px; font-size: 14px; color: #6b7280;">If you did not expect to receive this request, please ignore this email.</p>
            </div>
          </div>
        `,
      });
      
      return { success: true, recipient: recipient.email };
    } catch (error) {
      console.error('Failed to send email to', recipient.email, error);
      return { success: false, recipient: recipient.email, error: (error as Error).message };
    }
  });

  const emailResults = await Promise.all(emailPromises);
  const successfulEmails = emailResults.filter(r => r.success).map(r => r.recipient);
  const failedEmails = emailResults.filter(r => !r.success).map(r => ({ email: r.recipient, error: r.error }));

  // Update the signature request's updated_at timestamp
  await supabaseAdmin
    .from('signature_requests')
    .update({
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId);

  return {
    success: true,
    message: `Successfully resent to ${successfulEmails.length} recipient(s)`,
    successfulEmails,
    failedEmails,
  };
};

// Main handler

serve(async (req) => {
  const { pathname } = new URL(req.url);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsPreflightHeaders });
  }
  if (req.method === 'GET' && pathname === '/health') {
    return jsonResponse({ status: 'ok' });
  }
  if (req.method !== 'POST' || pathname !== '/') {
    return jsonResponse({ error: 'Not found' }, 404);
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('Authorization header is required');
    }
    const user = await resolveUserByToken(authHeader.replace('Bearer ', ''), supabaseAdmin);
    if (!user) {
      throw new Error('Invalid or expired authentication token');
    }

    // Check rate limiting (10 requests per minute per user)
    const rateLimitResult = await checkRateLimit(user.id, 10, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    const requestBody = await req.json();

    const validation = validateRequest(requestBody);
    if (!validation.valid) {
      return jsonResponse({ error: validation.error }, 400);
    }

    const result = await resendSignatureRequest(
      requestBody.requestId,
      user.id,
      requestBody.recipientIds
    );
    return jsonResponse(result, 200);
  } catch (error) {
    console.error('Error resending signature request:', error);
    return jsonResponse({ error: (error as Error).message }, 500);
  }
});
