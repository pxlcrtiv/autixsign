import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import {
  corsHeaders,
  corsHeadersWithMethods as corsPreflightHeaders,
  jsonResponse,
} from "../_shared/cors.ts";
import {
  checkRateLimit,
  getClientIP,
  sendRateLimitResponse,
} from "../_shared/rateLimiter.ts";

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

/** The slice of get_signing_context's JSON this endpoint consumes. */
interface SigningContext {
  request: { status: string };
  document: { file_path: string };
}

const INVALID_TOKEN_MESSAGE = "Invalid or expired signature request";

const PREVIEW_TTL_SECONDS = 3600;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsPreflightHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  // Same posture as complete-signature: without this the endpoint is a
  // token-validity oracle (spec review of ticket #42).
  const rateLimitResult = await checkRateLimit(await getClientIP(req), 20, 60);
  if (!rateLimitResult.allowed) {
    return sendRateLimitResponse(rateLimitResult);
  }

  try {
    const { token } = await req.json();
    if (!token || typeof token !== "string") {
      return jsonResponse({ error: "token is required" }, 400);
    }

    // Single source of token rules: the same RPC the signing page calls
    // (ADR-0002) — token validity, expiry and the COALESCE'd document path
    // (ADR-0004) all live there, so this endpoint cannot drift from it.
    const { data: context, error } = await supabase.rpc("get_signing_context", {
      p_token: token,
    });
    if (error) throw error;
    if (!context) {
      return jsonResponse({ error: INVALID_TOKEN_MESSAGE }, 404);
    }

    // A voided or expired request has nothing to preview (complete-signature
    // rejects completed requests the same way).
    const typed = context as SigningContext;
    if (typed.request.status === "voided" || typed.request.status === "expired") {
      return jsonResponse({ error: INVALID_TOKEN_MESSAGE }, 404);
    }

    const path = typed.document.file_path;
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
