import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.80.0';
import { createResendClient, EMAIL_SKIP_REASON } from "../_shared/resend.ts";
import { checkRateLimit, sendRateLimitResponse, validateRequestSize } from "../_shared/rateLimiter.ts";
import { addWatermarkToPdf } from "../_shared/watermark.ts";
import { buildSignatureFieldRows } from "../_shared/signatureFields.ts";
import { escapeHtml } from "../_shared/html.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { resolveUserByToken } from "../_shared/auth.ts";

// Initialize environment variables
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;


// Maximum recipients per request
const MAX_RECIPIENTS = 50;

// Recipient entry provided in the request body
interface RecipientInput {
  email: string;
  name?: string;
  role?: string;
}

// Download the shared document, watermark it, and store a copy scoped to
// this signature request (ticket #20). Throws on any failure — the caller
// decides how to surface it.
async function storeWatermarkedCopy(opts: {
  documentId: string;
  requestId: string;
  text: string;
}): Promise<void> {
  const { data: docRow, error: docErr } = await supabaseClient
    .from("documents")
    .select("file_path")
    .eq("id", opts.documentId)
    .single();
  if (docErr || !docRow) throw new Error(docErr?.message ?? "Document not found");

  const { data: pdfBlob, error: downloadErr } = await supabaseClient.storage
    .from("documents")
    .download(docRow.file_path);
  if (downloadErr || !pdfBlob) {
    throw new Error(downloadErr?.message ?? "Document download failed");
  }

  const watermarked = await addWatermarkToPdf(
    new Uint8Array(await pdfBlob.arrayBuffer()),
    opts.text
  );

  const copyPath = `watermarked/${opts.requestId}.pdf`;
  const { error: uploadErr } = await supabaseClient.storage
    .from("documents")
    .upload(copyPath, watermarked, {
      contentType: "application/pdf",
      upsert: true,
    });
  if (uploadErr) throw new Error(uploadErr.message);

  const { error: pathErr } = await supabaseClient
    .from("signature_requests")
    .update({ watermarked_file_path: copyPath })
    .eq("id", opts.requestId);
  if (pathErr) throw new Error(pathErr.message);
}

serve(async (req) => {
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
    const user = await resolveUserByToken(token, supabaseClient);

    if (!user) {
      throw new Error("Unauthorized");
    }

    // Check rate limiting (20 requests per minute per user)
    const rateLimitResult = await checkRateLimit(user.id, 20, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    const { documentId, title, message, recipients, expiresAt, watermark, fields } = await req.json();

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
    // Never construct Resend unconditionally — its constructor throws
    // without a key (see _shared/resend.ts); email is best-effort.
    const resend = createResendClient();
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
        if (!resend) throw new Error(EMAIL_SKIP_REASON);
        await resend.emails.send({
          from: "AutoSign <onboarding@resend.dev>",
          to: [recipient.email],
          subject: `${title} - Signature Request`,
          html: `
            <h1>You have a document to sign</h1>
            <p>Hello ${escapeHtml(recipient.name ?? "there")},</p>
            <p>${escapeHtml(user.email ?? "")} has sent you a document titled "${escapeHtml(title)}" for signature.</p>
            ${message ? `<p><strong>Message:</strong> ${escapeHtml(message)}</p>` : ''}
            <p><a href="${escapeHtml(signUrl)}" style="background-color: #0ea5e9; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Review & Sign Document</a></p>
            <p>Or copy this link: ${escapeHtml(signUrl)}</p>
            ${expiresAt ? `<p><em>This request expires on ${new Date(expiresAt).toLocaleDateString()}</em></p>` : ''}
          `,
        });
        console.log("Email sent to:", recipient.email);
      } catch (emailError) {
        console.error("Error sending email to", recipient.email, emailError);
        if (!resend) {
          // House-style visibility: a misconfigured deploy must not read as
          // "request sent, emails delivered" — leave an audit trail.
          await supabaseClient.from("audit_logs").insert({
            signature_request_id: signatureRequest.id,
            user_id: user.id,
            action: "email_skipped_missing_api_key",
            details: { recipient: recipient.email },
          });
        }
      }

      return recipientData;
    });

    const createdRecipients = await Promise.all(recipientPromises);

    // Persist placed signature fields (ticket #46): the UI has always sent
    // them, but they were silently dropped — signature_fields stayed empty
    // and the assembler could only fall back to the default signature block.
    if (Array.isArray(fields) && fields.length > 0) {
      const fieldRows = buildSignatureFieldRows(
        fields,
        signatureRequest.id,
        createdRecipients.map((r) => r.id)
      );

      if (fieldRows.length > 0) {
        const { error: fieldsError } = await supabaseClient
          .from('signature_fields')
          .insert(fieldRows);
        if (fieldsError) {
          console.error('Failed to persist signature fields:', fieldsError);
          // Not fatal (assembly falls back to the default signature block),
          // but it must be visible — like watermark failures.
          await supabaseClient.from('audit_logs').insert({
            signature_request_id: signatureRequest.id,
            user_id: user.id,
            action: 'signature_fields_persist_failed',
            details: { error: fieldsError.message },
          });
        }
      }
    }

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

    // Ticket #20: a watermark-enabled send stores a PER-REQUEST watermarked
    // copy — the shared document's original stays intact for future sends,
    // and the signing context serves COALESCE(watermarked_file_path, file_path)
    // so recipients see the watermark with no reader-side change.
    let watermarkApplied: boolean | undefined;
    if (watermark?.enabled) {
      try {
        await storeWatermarkedCopy({
          documentId,
          requestId: signatureRequest.id,
          text: watermark.text?.trim() ? watermark.text : "Confidential - Draft",
        });
        watermarkApplied = true;
      } catch (watermarkError) {
        watermarkApplied = false;
        console.error("Watermark processing failed:", watermarkError);
        // The send already committed — record the failure where it can be
        // seen (recipients would otherwise read the unwatermarked PDF with
        // only a server log to show for it).
        await supabaseClient.from("audit_logs").insert({
          signature_request_id: signatureRequest.id,
          user_id: user.id,
          action: "watermark_failed",
          details: { error: String(watermarkError) },
        });
      }
    }

    return new Response(
      JSON.stringify({
        signatureRequest,
        recipients: createdRecipients,
        ...(watermarkApplied !== undefined ? { watermarkApplied } : {}),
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
});
