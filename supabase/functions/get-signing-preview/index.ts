import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "@supabase/supabase-js";
import {
  corsHeaders,
  corsHeadersWithMethods as corsPreflightHeaders,
  jsonResponse,
} from "../_shared/cors.ts";

// Ticket #42: the signing page runs in the browser as an anonymous token
// holder, and storage RLS only lets users read their own folder — so the
// browser could never create the signed URL it needed (recipients saw the
// "Document preview not available" fallback). This function validates the
// signing token server-side (same rules as get_signing_context, ADR-0002)
// and hands back a short-lived signed URL for the document the signer
// will actually see (COALESCE(watermarked_file_path, file_path), ADR-0004).

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

interface PreviewRow {
  id: string;
  signature_requests: {
    id: string;
    expires_at: string | null;
    watermarked_file_path: string | null;
    documents: { file_path: string };
  };
}

const PREVIEW_TTL_SECONDS = 3600;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsPreflightHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const { token } = await req.json();
    if (!token || typeof token !== "string") {
      return jsonResponse({ error: "token is required" }, 400);
    }

    const { data, error } = await supabase
      .from("signature_recipients")
      .select(
        "id, signature_requests!inner(id, expires_at, watermarked_file_path, documents!inner(file_path))"
      )
      .eq("token", token)
      .returns<PreviewRow[]>()
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return jsonResponse({ error: "Invalid or expired signature request" }, 404);
    }

    const request = data.signature_requests;
    if (request.expires_at && new Date(request.expires_at) <= new Date()) {
      return jsonResponse({ error: "Invalid or expired signature request" }, 404);
    }

    // Serve the copy the signer has been shown all along (per-request
    // watermark if one was applied, otherwise the shared original).
    const path = request.watermarked_file_path ?? request.documents.file_path;
    const { data: signed, error: signError } = await supabase.storage
      .from("documents")
      .createSignedUrl(path, PREVIEW_TTL_SECONDS);
    if (signError || !signed) {
      throw new Error(signError?.message ?? "Could not create signed URL");
    }

    return jsonResponse({ url: signed.signedUrl });
  } catch (error) {
    console.error("Error creating signing preview:", error);
    return jsonResponse({ error: "Failed to create preview URL" }, 500);
  }
});
