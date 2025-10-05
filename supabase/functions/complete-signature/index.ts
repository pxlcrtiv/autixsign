import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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

    // Check if all recipients have signed
    const { data: allRecipients } = await supabaseClient
      .from("signature_recipients")
      .select("status")
      .eq("signature_request_id", recipient.signature_request_id);

    const allSigned = allRecipients?.every((r) => r.status === "signed");

    if (allSigned) {
      // Update signature request as completed
      await supabaseClient
        .from("signature_requests")
        .update({
          status: "completed",
          completed_at: new Date().toISOString(),
        })
        .eq("id", recipient.signature_request_id);

      console.log("All signatures completed for request:", recipient.signature_request_id);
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