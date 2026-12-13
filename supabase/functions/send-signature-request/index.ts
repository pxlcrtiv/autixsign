import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { checkRateLimit, sendRateLimitResponse, validateRequestSize } from "../_shared/rateLimiter.ts";

// Initialize environment variables
const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const RESEND_API_KEY = process.env.RESEND_API_KEY!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Maximum recipients per request
const MAX_RECIPIENTS = 50;

// Recipient entry provided in the request body
interface RecipientInput {
  email: string;
  name?: string;
  role?: string;
}

export default async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Validate request size (max 5MB)
    const sizeValidation = await validateRequestSize(req, 5 * 1024 * 1024);
    if (!sizeValidation.valid) {
      return new Response(
        JSON.stringify({ error: 'Request too large' }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const authHeader = req.headers.get("Authorization")!;
    const token = authHeader.replace("Bearer ", "");
    const { data: { user } } = await supabaseClient.auth.getUser(token);

    if (!user) {
      throw new Error("Unauthorized");
    }

    // Check rate limiting (20 requests per minute per user)
    const rateLimitResult = await checkRateLimit(user.id, 20, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    const { documentId, title, message, recipients, expiresAt, watermark } = await req.json();

    // Validate recipient count
    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      throw new Error("At least one recipient is required");
    }

    if (recipients.length > MAX_RECIPIENTS) {
      return new Response(
        JSON.stringify({ error: `Maximum ${MAX_RECIPIENTS} recipients allowed per request` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log("Creating signature request for document:", documentId);

    // Update document with watermark settings if provided
    if (watermark && watermark.enabled) {
      const { error: updateDocError } = await supabaseClient
        .from("documents")
        .update({
          watermark_enabled: true,
          watermark_text: watermark.text,
          watermark_type: watermark.type
        })
        .eq("id", documentId);

      if (updateDocError) {
        console.warn("Warning: Failed to update document with watermark settings:", updateDocError);
      }
    }

    // Create signature request
    const { data: signatureRequest, error: requestError } = await supabaseClient
      .from("signature_requests")
      .insert({
        document_id: documentId,
        sender_id: user.id,
        title,
        message,
        status: "sent",
        expires_at: expiresAt || null,
      })
      .select()
      .single();

    if (requestError) {
      console.error("Error creating signature request:", requestError);
      throw requestError;
    }

    console.log("Signature request created:", signatureRequest.id);

    // Create recipients and send emails
    const resend = new Resend(RESEND_API_KEY);
    const recipientPromises = recipients.map(async (recipient: RecipientInput, index: number) => {
      const token = crypto.randomUUID();

      const { data: recipientData, error: recipientError } = await supabaseClient
        .from("signature_recipients")
        .insert({
          signature_request_id: signatureRequest.id,
          email: recipient.email,
          name: recipient.name,
          role: recipient.role || "signer",
          order_index: index,
          status: "sent",
          token,
        })
        .select()
        .single();

      if (recipientError) {
        console.error("Error creating recipient:", recipientError);
        throw recipientError;
      }

      // Send email
      const signUrl = `${req.headers.get("origin")}/sign/${token}`;
      
      try {
        await resend.emails.send({
          from: "AutoSign <onboarding@resend.dev>",
          to: [recipient.email],
          subject: `${title} - Signature Request`,
          html: `
            <h1>You have a document to sign</h1>
            <p>Hello ${recipient.name},</p>
            <p>${user.email} has sent you a document titled "${title}" for signature.</p>
            ${message ? `<p><strong>Message:</strong> ${message}</p>` : ''}
            <p><a href="${signUrl}" style="background-color: #0ea5e9; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Review & Sign Document</a></p>
            <p>Or copy this link: ${signUrl}</p>
            ${expiresAt ? `<p><em>This request expires on ${new Date(expiresAt).toLocaleDateString()}</em></p>` : ''}
          `,
        });
        console.log("Email sent to:", recipient.email);
      } catch (emailError) {
        console.error("Error sending email to", recipient.email, emailError);
      }

      return recipientData;
    });

    const createdRecipients = await Promise.all(recipientPromises);

    // Log audit trail
    await supabaseClient.from("audit_logs").insert({
      signature_request_id: signatureRequest.id,
      user_id: user.id,
      action: "request_sent",
      details: {
        recipients: recipients.map((r: RecipientInput) => r.email),
        title,
      },
    });

    return new Response(
      JSON.stringify({
        signatureRequest,
        recipients: createdRecipients,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error in send-signature-request:", error);
    const message =
      typeof error === "object" && error !== null && "message" in error
        ? error.message
        : undefined;
    return new Response(
      JSON.stringify({ error: message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
}