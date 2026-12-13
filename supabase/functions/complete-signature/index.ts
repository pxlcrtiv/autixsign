import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as crypto from 'https://deno.land/std@0.168.0/node/crypto.ts';
import { checkRateLimit, getClientIP, sendRateLimitResponse } from "../_shared/rateLimiter.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { Resend } from "resend";
import { buildCompletionEmails, sendCompletionEmails } from "../_shared/completionEmail.ts";


serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Get client IP for rate limiting
    const clientIp = await getClientIP(req);

    // Check rate limiting (20 requests per minute per IP)
    const rateLimitResult = await checkRateLimit(clientIp, 20, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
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

    const { token, signatureData, signedFields, ipAddress, userAgent } = await req.json();

    console.log("Processing signature completion for token:", token);

    // Get recipient by token
    const { data: recipient, error: recipientError } = await supabaseClient
      .from("signature_recipients")
      .select("*")
      .eq("token", token)
      .single();

    if (recipientError || !recipient) {
      return new Response(
        JSON.stringify({ error: "Invalid token" }),
        { 
          status: 400, 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        }
      );
    }

    // Verify that the recipient's signature request hasn't already been completed
    const { data: signatureRequest, error: requestError } = await supabaseClient
      .from("signature_requests")
      .select("status, title, sender_id")
      .eq("id", recipient.signature_request_id)
      .single();

    if (requestError || !signatureRequest) {
      return new Response(
        JSON.stringify({ error: "Invalid request" }),
        { 
          status: 400, 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        }
      );
    }

    if (signatureRequest.status === "completed") {
      return new Response(
        JSON.stringify({ error: "Request already completed" }),
        { 
          status: 400, 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        }
      );
    }

    // Update recipient status
    const { error: updateError } = await supabaseClient
      .from("signature_recipients")
      .update({
        status: "signed",
        signed_at: new Date().toISOString(),
        ip_address: ipAddress || req.headers.get("x-forwarded-for") || "unknown",
        user_agent: userAgent || req.headers.get("user-agent") || "unknown",
      })
      .eq("id", recipient.id);

    if (updateError) {
      console.error("Error updating recipient:", updateError);
      return new Response(
        JSON.stringify({ error: "Failed to update recipient status" }),
        { 
          status: 500, 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        }
      );
    }

    // Update signature fields with values
    if (signedFields && signedFields.length > 0) {
      const fieldUpdates = signedFields.map((field: { id: string; value: string | null }) =>
        supabaseClient
          .from("signature_fields")
          .update({ value: field.value })
          .eq("id", field.id)
          .eq("recipient_id", recipient.id) // Ensure only recipient can update their own fields
      );
      const results = await Promise.all(fieldUpdates.map(p => p.then(res => res).catch(err => err)));
      
      // Check for errors
      const errors = results.filter(res => res.error);
      if (errors.length > 0) {
        console.error("Error updating signature fields:", errors);
      }
    }

    // Create or update signature record with cryptographic verification
    const documentHash = crypto.createHash('sha256');
    documentHash.update(recipient.signature_request_id);
    const documentHashHex = documentHash.digest('hex');

    // Create signature record
    const { data: dbSignature, error: signatureError } = await supabaseClient
      .from('signatures')
      .upsert({
        document_id: recipient.signature_request_id, // Using signature_request_id as document_id for this function
        signer_name: recipient.name,
        signer_email: recipient.email,
        signature_data: signatureData,
        signed_at: new Date().toISOString(),
        status: 'completed',
        ip_address: ipAddress || req.headers.get("x-forwarded-for") || "unknown",
        user_agent: userAgent || req.headers.get("user-agent") || "unknown",
      }, {
        onConflict: 'signer_email,document_id'  // Update if conflict exists
      })
      .select()
      .single();

    if (signatureError) {
      console.error('Error creating signature record:', signatureError);
      return new Response(
        JSON.stringify({ error: "Failed to create signature record" }),
        { 
          status: 500, 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        }
      );
    }

    // Create verification record using the validate-signature function
    if (dbSignature) {
      try {
        const signatureRequest = await fetch(
          `${Deno.env.get('SUPABASE_URL')}/functions/v1/validate-signature/create-verification`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get('FUNCTION_SECRET')}`
            },
            body: JSON.stringify({
              signatureId: dbSignature.id,
              signatureData: signatureData,
              documentPath: recipient.signature_request_id
            })
          }
        );
        
        const verificationResult = await signatureRequest.json();
        if (!verificationResult.success) {
          console.warn('Failed to create verification record:', verificationResult.error);
        }
      } catch (verifyError) {
        console.warn('Error calling verification function:', verifyError);
      }

      // Generate legal timestamp for the signature
      try {
        const timestampResponse = await fetch(
          `${Deno.env.get('SUPABASE_URL')}/functions/v1/legal-timestamp/generate`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get('FUNCTION_SECRET')}`
            },
            body: JSON.stringify({
              signatureId: dbSignature.id
            })
          }
        );

        if (!timestampResponse.ok) {
          console.error('Failed to create legal timestamp:', await timestampResponse.text());
        } else {
          const timestampResult = await timestampResponse.json();
          console.log('Legal timestamp created:', timestampResult.timestampId);
        }
      } catch (timestampError) {
        console.error('Error creating legal timestamp:', timestampError);
        // Continue without timestamp
      }
    }

    // Check if all recipients have signed
    const { data: allRecipients, error: allRecipientsError } = await supabaseClient
      .from("signature_recipients")
      .select("status, name, email")
      .eq("signature_request_id", recipient.signature_request_id);

    if (allRecipientsError) {
      console.error("Error getting recipients:", allRecipientsError);
      return new Response(
        JSON.stringify({ error: "Failed to get recipients" }),
        { 
          status: 500, 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        }
      );
    }

    const allSigned = allRecipients && allRecipients.length > 0 && allRecipients.every((r: { status: string }) => r.status === "signed");
    let completedDocumentUrl: string | undefined;

    if (allSigned) {
      const now = new Date().toISOString();
      
      // Update signature request as completed
      const { error: requestUpdateError } = await supabaseClient
        .from("signature_requests")
        .update({
          status: "completed",
          completed_at: now,
        })
        .eq("id", recipient.signature_request_id);

      if (requestUpdateError) {
        console.error("Error updating request:", requestUpdateError);
      }

      console.log("All signatures completed for request:", recipient.signature_request_id);

      // Generate legal timestamp for the complete document
      try {
        const timestampResponse = await fetch(
          `${Deno.env.get('SUPABASE_URL')}/functions/v1/legal-timestamp/generate`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get('FUNCTION_SECRET')}`
            },
            body: JSON.stringify({
              documentId: recipient.signature_request_id // using signature_request_id as document id
            })
          }
        );

        if (!timestampResponse.ok) {
          console.error('Failed to create document legal timestamp:', await timestampResponse.text());
        } else {
          const timestampResult = await timestampResponse.json();
          console.log('Document legal timestamp created:', timestampResult.timestampId);
        }
      } catch (timestampError) {
        console.error('Error creating document legal timestamp:', timestampError);
        // Continue without timestamp
      }

      // Generate document certificate
      try {
        const certificateResponse = await fetch(
          `${Deno.env.get('SUPABASE_URL')}/functions/v1/generate-certificate/document`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get('FUNCTION_SECRET')}`
            },
            body: JSON.stringify({
              documentId: recipient.signature_request_id // using signature_request_id as document id
            })
          }
        );

        if (!certificateResponse.ok) {
          console.error('Failed to create document certificate:', await certificateResponse.text());
        } else {
          const certificateResult = await certificateResponse.json();
          console.log('Document certificate created:', certificateResult.certificateId);
        }
      } catch (certificateError) {
        console.error('Error creating document certificate:', certificateError);
        // Continue without certificate
      }

      // Assemble the fully-signed PDF (ticket #33) — same FUNCTION_SECRET
      // pattern as the timestamp/certificate calls above. Non-fatal: the
      // signatures are already stored; assembly failure is logged and the
      // response simply carries no download URL.
      try {
        const assemblyResponse = await fetch(
          `${Deno.env.get('SUPABASE_URL')}/functions/v1/process-pdf`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get('FUNCTION_SECRET')}`
            },
            body: JSON.stringify({ signatureRequestId: recipient.signature_request_id })
          }
        );

        if (!assemblyResponse.ok) {
          const failureBody = await assemblyResponse.text();
          console.error('Completed PDF assembly failed:', failureBody);
          // The request is already completed and signing cannot be retried —
          // make the loss visible instead of silent (review of issue #33).
          await supabaseClient.from('audit_logs').insert({
            signature_request_id: recipient.signature_request_id,
            action: 'completed_pdf_assembly_failed',
            user_id: recipient.user_id,
            details: { error: failureBody.slice(0, 500) },
          });
        } else {
          const assembly = await assemblyResponse.json();
          completedDocumentUrl = assembly?.completedDocumentUrl;
          console.log('Completed PDF assembled:', completedDocumentUrl ?? '(no url returned)');
        }
      } catch (assemblyError) {
        console.error('Completed PDF assembly error:', assemblyError);
      }

      // Completion notifications (ticket #21): every party — the sender
      // included — learns the document is complete. Failures are counted
      // and logged; they never break the signing response.
      try {
        const { data: senderProfile, error: senderProfileError } = await supabaseClient
          .from("profiles")
          .select("email")
          .eq("user_id", signatureRequest.sender_id)
          .single();
        if (senderProfileError || !senderProfile?.email) {
          // Never drop the requester silently — log why they are skipped.
          console.warn(
            "Completion notifications: sender email unresolved, requester skipped:",
            senderProfileError?.message ?? "no profile email"
          );
        }

        const emails = buildCompletionEmails({
          title: signatureRequest.title || "Document",
          senderEmail: senderProfile?.email ?? "",
          parties: allRecipients.map((r: { name?: string | null; email: string }) => ({
            name: r.name,
            email: r.email,
          })),
        });

        const apiKey = Deno.env.get("RESEND_API_KEY");
        if (!apiKey) {
          console.error(
            "Completion notifications: RESEND_API_KEY is not set — every send will fail"
          );
        }
        const outcome = await sendCompletionEmails({
          emails,
          transport: new Resend(apiKey),
        });
        console.log("Completion notifications:", outcome);
      } catch (notifyError) {
        console.error("Completion notifications failed:", notifyError);
      }
    }

    // Log audit trail
    await supabaseClient.from("audit_logs").insert({
      signature_request_id: recipient.signature_request_id,
      user_id: recipient.user_id,
      action: "document_signed",
      details: {
        recipient_email: recipient.email,
        recipient_name: recipient.name,
        ip_address: ipAddress || req.headers.get("x-forwarded-for") || "unknown",
        user_agent: userAgent || req.headers.get("user-agent") || "unknown",
      },
      ip_address: ipAddress || req.headers.get("x-forwarded-for") || "unknown",
      user_agent: userAgent || req.headers.get("user-agent") || "unknown",
    });

    return new Response(
      JSON.stringify({
        success: true,
        completed: allSigned,
        ...(completedDocumentUrl ? { completedDocumentUrl } : {}),
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error in complete-signature:", error);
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