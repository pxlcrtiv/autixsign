import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as crypto from 'https://deno.land/std@0.168.0/node/crypto.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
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

    const { token, signatureData, signedFields } = await req.json();

    console.log("Processing signature completion for token:", token);

    // Get recipient by token
    const { data: recipient, error: recipientError } = await supabaseClient
      .from("signature_recipients")
      .select("*, signature_requests(*)")
      .eq("token", token)
      .single();

    if (recipientError || !recipient) {
      throw new Error("Invalid token");
    }

    // Update recipient status
    const { error: updateError } = await supabaseClient
      .from("signature_recipients")
      .update({
        status: "signed",
        signed_at: new Date().toISOString(),
        ip_address: req.headers.get("x-forwarded-for") || "unknown",
      })
      .eq("id", recipient.id);

    if (updateError) {
      console.error("Error updating recipient:", updateError);
      throw updateError;
    }

    // Update signature fields with values
    if (signedFields && signedFields.length > 0) {
      const fieldUpdates = signedFields.map((field: any) =>
        supabaseClient
          .from("signature_fields")
          .update({ value: field.value })
          .eq("id", field.id)
      );
      await Promise.all(fieldUpdates);
    }

    // Create or update signature record with cryptographic verification
    const documentHash = crypto.createHash('sha256');
    documentHash.update(recipient.signature_requests.document_id);
    const documentHashHex = documentHash.digest('hex');

    // Create signature record
    const { data: dbSignature, error: signatureError } = await supabaseClient
      .from('signatures')
      .upsert({
        document_id: recipient.signature_requests.document_id,
        signer_name: recipient.name,
        signer_email: recipient.email,
        signature_data: signatureData,
        signed_at: new Date().toISOString(),
        status: 'completed'
      })
      .select()
      .single();

    if (signatureError) {
      console.error('Error creating signature record:', signatureError);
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
              documentPath: recipient.signature_requests.document_id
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
    const { data: allRecipients } = await supabaseClient
      .from("signature_recipients")
      .select("status")
      .eq("signature_request_id", recipient.signature_request_id);

    const allSigned = allRecipients?.every((r) => r.status === "signed");

    if (allSigned) {
      const now = new Date().toISOString();
      
      // Update signature request as completed
      await supabaseClient
        .from("signature_requests")
        .update({
          status: "completed",
          completed_at: now,
        })
        .eq("id", recipient.signature_request_id);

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
              documentId: recipient.signature_requests.document_id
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
              documentId: recipient.signature_requests.document_id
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
    }

    // Log audit trail
    await supabaseClient.from("audit_logs").insert({
      signature_request_id: recipient.signature_request_id,
      user_id: recipient.user_id,
      action: "document_signed",
      details: {
        recipient_email: recipient.email,
        recipient_name: recipient.name,
      },
      ip_address: req.headers.get("x-forwarded-for") || "unknown",
      user_agent: req.headers.get("user-agent") || "unknown",
    });

    return new Response(
      JSON.stringify({
        success: true,
        completed: allSigned,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error: any) {
    console.error("Error in complete-signature:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});