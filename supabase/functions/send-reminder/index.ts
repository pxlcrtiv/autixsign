import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from 'npm:resend@4';
import { corsHeaders, corsHeadersWithMethods as corsPreflightHeaders, jsonResponse } from "../_shared/cors.ts";
import { checkRateLimit, sendRateLimitResponse } from "../_shared/rateLimiter.ts";
import { shouldRemind, REMINDER_WINDOW_DAYS } from "../_shared/reminderPolicy.ts";

// Framework convention: Deno serve + Deno.env (ADR-0003). This function has
// no caller authentication — the scheduled route is guarded by CRON_SECRET.
const supabase = createClient(
  Deno.env.get('SUPABASE_URL') || '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
);

// The Resend constructor THROWS without a key — never build one blindly.
const resendKey = Deno.env.get('RESEND_API_KEY');
const resend = resendKey ? new Resend(resendKey) : null;

// Email template for signature reminders
const reminderEmailTemplate = ({
  recipientName,
  documentTitle,
  signatureLink,
  senderName,
  expiryDate
}: {
  recipientName: string;
  documentTitle: string;
  signatureLink: string;
  senderName: string;
  expiryDate?: string;
}) => `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Document Signature Reminder</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
        .container { background: #f9f9f9; border-radius: 8px; padding: 30px; }
        .header { background: linear-gradient(135deg, #6366f1, #4f46e5); color: white; padding: 20px; border-radius: 8px 8px 0 0; margin: -30px -30px 30px -30px; }
        .button { display: inline-block; background: #6366f1; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 500; margin: 20px 0; }
        .button:hover { background: #4f46e5; }
        .footer { margin-top: 30px; font-size: 14px; color: #666; text-align: center; }
        .highlight { font-weight: 600; color: #6366f1; }
        .expiry-note { background: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 6px; margin: 20px 0; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h2>Document Signature Reminder</h2>
        </div>
        
        <p>Hi ${recipientName},</p>
        
        <p>This is a friendly reminder that ${senderName} has requested your signature on the document <span class="highlight">"${documentTitle}"</span>.</p>
        
        <p>Please review and sign the document at your earliest convenience by clicking the button below:</p>
        
        <a href="${signatureLink}" class="button">Sign Document</a>
        
        ${expiryDate ? `
        <div class="expiry-note">
            <strong>Note:</strong> This document request will expire on ${expiryDate}.
        </div>
        ` : ''}
        
        <p>If you have any questions or need assistance, please contact ${senderName} directly.</p>
        
        <div class="footer">
            <p>This email was sent automatically by AutoSign. Please do not reply to this message.</p>
        </div>
    </div>
</body>
</html>
`;

// Main API endpoint
const handleManualReminders = async (req: Request): Promise<Response> => {
  try {
    // Parse request body
    const body = await req.json();
    const { signatureRequestId, recipientEmails = [] } = body;

    // Validate required parameters
    if (!signatureRequestId) {
      return jsonResponse({ error: 'signatureRequestId is required' }, 400);
    }

    // Get signature request details
    const { data: signatureRequest, error: requestError } = await supabase
      .from('signature_requests')
      .select('id, title, sender_id, expires_at, message')
      .eq('id', signatureRequestId)
      .single();

    if (requestError || !signatureRequest) {
      console.error('Failed to fetch signature request:', requestError);
      return jsonResponse({ error: 'Failed to fetch signature request' }, 404);
    }

    // Check rate limiting (30 requests per minute for scheduled, 10 for manual)
    const isManual = recipientEmails.length > 0;
    const rateLimitResult = await checkRateLimit(signatureRequest.sender_id, isManual ? 10 : 30, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    // Get sender details
    const { data: sender, error: senderError } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('user_id', signatureRequest.sender_id)
      .single();

    if (senderError || !sender) {
      console.error('Failed to fetch sender details:', senderError);
      return jsonResponse({ error: 'Failed to fetch sender details' }, 500);
    }

    // Fetch pending recipients for this request
    let query = supabase
      .from('signature_recipients')
      .select('id, email, name, recipient_index, signed_at, token')
      .eq('signature_request_id', signatureRequestId)
      .is('signed_at', null); // Only send reminders to those who haven't signed yet

    // Filter by specific recipients if provided
    if (recipientEmails.length > 0) {
      query = query.in('email', recipientEmails);
    }

    const { data: recipients, error: recipientsError } = await query;

    if (recipientsError || !recipients || recipients.length === 0) {
      console.error('No pending recipients found:', recipientsError);
      return jsonResponse({ 
        error: recipientsError ? 'Failed to fetch recipients' : 'No pending recipients found',
        status: recipientsError ? 500 : 404
      }, recipientsError ? 500 : 404);
    }

    // Send reminder emails
    const sentEmails = [];
    const failedEmails = [];

    for (const recipient of recipients) {
      try {
        // Generate signature link
        const signatureLink = `${Deno.env.get('FRONTEND_URL')}/sign/${recipient.token}`;

        // Format expiry date if exists
        let formattedExpiryDate = null;
        if (signatureRequest.expires_at) {
          formattedExpiryDate = new Date(signatureRequest.expires_at).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
          });
        }

        // Send email via Resend
        if (!resend) throw new Error('RESEND_API_KEY not set — email skipped');
        const emailResponse = await resend.emails.send({
          from: `AutoSign <${Deno.env.get('EMAIL_FROM')}>`,
          to: recipient.email,
          subject: `Reminder: Please sign "${signatureRequest.title}"`,
          html: reminderEmailTemplate({
            recipientName: recipient.name || 'there',
            documentTitle: signatureRequest.title,
            signatureLink,
            senderName: sender.full_name || 'AutoSign',
            expiryDate: formattedExpiryDate
          })
        });

        if (emailResponse.error) {
          throw new Error(emailResponse.error.message);
        }

        sentEmails.push(recipient.email);

        // Log reminder in audit logs
        await supabase.from('audit_logs').insert({
          action: 'reminder_sent',
          entity_type: 'signature_request',
          entity_id: signatureRequestId,
          user_id: signatureRequest.sender_id,
          details: JSON.stringify({
            recipient_email: recipient.email,
            recipient_name: recipient.name
          })
        });

      } catch (emailError) {
        console.error(`Failed to send reminder to ${recipient.email}:`, emailError);
        failedEmails.push({
          email: recipient.email,
          error: emailError.message
        });
      }
    }

    // Return results
    return jsonResponse({
      success: true,
      message: `Reminders sent to ${sentEmails.length} recipients`,
      sent: sentEmails,
      failed: failedEmails
    });

  } catch (error) {
    console.error('Error processing reminder request:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
};

// Set up scheduled reminders endpoint (for cron jobs)
const handleScheduledReminders = async (req: Request): Promise<Response> => {
  try {
    // Verify this is called from a trusted source (e.g., Supabase Edge Functions cron)
    const authHeader = req.headers.get('Authorization');
    if (!Deno.env.get('CRON_SECRET')) {
      // Configured-but-empty is indistinguishable from a forgotten secret;
      // say so loudly instead of failing auth every night with no trace.
      console.error(
        'send-reminder/scheduled: CRON_SECRET is not set — cron invocations will be rejected'
      );
    }
    if (authHeader !== `Bearer ${Deno.env.get('CRON_SECRET')}`) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    // Find signature requests that need reminders
    // - Not completed
    // - Not expired
    // - Have recipients who haven't signed
    // - Last reminder was more than X days ago or never sent
    const now = new Date();
    const windowEnd = new Date(now);
    windowEnd.setDate(windowEnd.getDate() + REMINDER_WINDOW_DAYS);

    // Candidates inside the 7-day expiry window. The reminderPolicy
    // predicate makes the precise decision (expiry sanity + the 48h spam
    // guard) so the rules live in one tested place — requests with no
    // expiry and requests already reminded recently are excluded (AC3).
    const { data: candidates, error: requestsError } = await supabase
      .from('signature_requests')
      .select('id, title, sender_id, expires_at, completed_at, last_reminder_sent')
      .is('completed_at', null)
      .gte('expires_at', now.toISOString())
      .lte('expires_at', windowEnd.toISOString());

    if (requestsError) {
      console.error('Failed to fetch reminder candidates:', requestsError);
      return jsonResponse({ error: 'Failed to fetch reminder candidates' }, 500);
    }

    const signatureRequests = (candidates ?? []).filter((r) => shouldRemind(r, now));
    if (signatureRequests.length === 0) {
      console.log('No signature requests need reminders');
      return jsonResponse({ message: 'No signature requests need reminders' });
    }

    // Process each request
    let totalRemindersSent = 0;
    
    for (const request of signatureRequests) {
      let requestReminders = 0;
      // Get pending recipients for this request
      const { data: recipients, error: recipientsError } = await supabase
        .from('signature_recipients')
        .select('id, email, name, token')
        .eq('signature_request_id', request.id)
        .is('signed_at', null);

      if (recipientsError || !recipients || recipients.length === 0) {
        continue;
      }

      // Get sender details
      const { data: sender, error: senderError } = await supabase
        .from('profiles')
        .select('full_name, email')
        .eq('user_id', request.sender_id)
        .single();

      if (senderError || !sender) {
        continue;
      }

      // Send reminders to each recipient
      for (const recipient of recipients) {
        try {
          const signatureLink = `${Deno.env.get('FRONTEND_URL')}/sign/${recipient.token}`;
          
          let formattedExpiryDate = null;
          if (request.expires_at) {
            formattedExpiryDate = new Date(request.expires_at).toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            });
          }

          // Send email — Resend reports failures via `error`, not throws
          if (!resend) throw new Error('RESEND_API_KEY not set — email skipped');
          const { error: sendError } = await resend.emails.send({
            from: `AutoSign <${Deno.env.get('EMAIL_FROM')}>`,
            to: recipient.email,
            subject: `Reminder: Please sign "${request.title}"`,
            html: reminderEmailTemplate({
              recipientName: recipient.name || 'there',
              documentTitle: request.title,
              signatureLink,
              senderName: sender.full_name || 'AutoSign',
              expiryDate: formattedExpiryDate
            })
          });
          if (sendError) {
            throw new Error(sendError.message);
          }

          totalRemindersSent++;
          requestReminders++;

        } catch (emailError) {
          console.error(`Failed to send scheduled reminder to ${recipient.email}:`, emailError);
        }
      }

      // Update last reminder sent timestamp
      await supabase
        .from('signature_requests')
        .update({ last_reminder_sent: now.toISOString() })
        .eq('id', request.id);

      // Per-document run history (AC4): pg_cron records the job, this
      // records what it actually did.
      if (requestReminders > 0) {
        await supabase.from('audit_logs').insert({
          signature_request_id: request.id,
          action: 'reminder_sent',
          details: { reminders: requestReminders, scheduled: true },
        });
      }
    }

    return jsonResponse({
      success: true,
      message: `Scheduled reminders sent to ${totalRemindersSent} recipients`,
      totalRequestsProcessed: signatureRequests.length
    });

  } catch (error) {
    console.error('Error processing scheduled reminders:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
};

// Framework-agnostic response helper (same shape as the other functions)

serve(async (req) => {
  const { pathname } = new URL(req.url);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsPreflightHeaders });
  }
  if (req.method === 'GET' && pathname === '/health') {
    return jsonResponse({ status: 'ok' });
  }
  if (req.method === 'POST' && pathname === '/') {
    return handleManualReminders(req);
  }
  if ((req.method === 'GET' || req.method === 'POST') && pathname === '/scheduled') {
    return handleScheduledReminders(req);
  }
  return jsonResponse({ error: 'Not found' }, 404);
});