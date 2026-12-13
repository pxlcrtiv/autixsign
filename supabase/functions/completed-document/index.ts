// completed-document (issue #46 item 4): the one endpoint behind the
// Dashboard's "Signed copy" button and the admin "Rebuild" action.
//
//   POST { documentId, action?: 'url' | 'rebuild' }   (default 'url')
//
//   url      → { success, signedUrl }  (7-day TTL, matches process-pdf)
//            → { success, assembled: false }  when no completed request or
//              assembly has not produced a file yet
//   rebuild  → re-runs process-pdf (idempotent: assembles when missing,
//              returns the stored URL when present) — admin only.
//
// Auth: caller's JWT (authenticateCaller); queries run service-role, so
// authorization is explicit — owner (documents.user_id) or admin may view,
// admin only may rebuild (resolveCompletedDocumentAccess, unit-tested).

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { authenticateCaller } from "../_shared/auth.ts";
import { resolveCompletedDocumentAccess } from "../_shared/completedDocument.ts";
import { callEdgeFunction } from "../_shared/callFunction.ts";
import { checkRateLimit, sendRateLimitResponse } from "../_shared/rateLimiter.ts";
import {
  corsHeadersWithMethods as corsPreflightHeaders,
  jsonResponse,
  securityHeaders,
} from "../_shared/cors.ts";

/** Signed-URL lifetime for assembled-document downloads (matches process-pdf). */
const SIGNED_URL_TTL_SECONDS = 7 * 24 * 3600;

const json = (body: unknown, status = 200) =>
  jsonResponse(body, status, { ...securityHeaders });

interface DocumentRow {
  id: string;
  user_id: string;
}

interface CompletedRequestRow {
  id: string;
  completed_document_path: string | null;
}

async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsPreflightHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const caller = await authenticateCaller(req);
  if (!caller) {
    return json({ error: "Authentication required" }, 401);
  }

  // Same contract as generate-audit-trail: keyed by user id, 10/min, and the
  // standard retryAfter/limit/remaining 429 body.
  const rate = await checkRateLimit(caller.user.id, 10, 60);
  if (!rate.allowed) {
    return sendRateLimitResponse(rate);
  }

  let body: { documentId?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  const documentId = typeof body.documentId === "string" ? body.documentId : "";
  const action = body.action === "rebuild" ? "rebuild" : "url";
  if (!documentId) {
    return json({ error: "documentId is required" }, 400);
  }

  // 1) the document — owner identity for the access decision
  const { data: documentRow, error: documentError } = await caller.client
    .from("documents")
    .select("id, user_id")
    .eq("id", documentId)
    .maybeSingle<DocumentRow>();
  if (documentError) {
    return json({ error: "Could not load the document" }, 500);
  }

  // 2) the newest completed request — carries the assembled file
  const { data: requestRow, error: requestError } = await caller.client
    .from("signature_requests")
    .select("id, completed_document_path")
    .eq("document_id", documentId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle<CompletedRequestRow>();
  if (requestError) {
    return json({ error: "Could not load the signature request" }, 500);
  }

  // 3) admin role (explicit — queries run service-role)
  const { data: adminRole } = await caller.client
    .from("user_roles")
    .select("role")
    .eq("user_id", caller.user.id)
    .eq("role", "admin")
    .maybeSingle();

  const access = resolveCompletedDocumentAccess({
    ownerId: documentRow?.user_id ?? "",
    callerId: caller.user.id,
    isAdmin: adminRole !== null,
  });
  if (!access.canView) {
    return json({ error: "Not authorized" }, 403);
  }

  if (action === "rebuild") {
    if (!access.canRebuild) {
      return json({ error: "Admin role required to rebuild" }, 403);
    }
    if (!requestRow) {
      return json({ error: "No completed request for this document" }, 404);
    }
    const call = await callEdgeFunction("process-pdf", {
      signatureRequestId: requestRow.id,
    });
    const payload = call.json<{ completedDocumentUrl?: string; error?: string }>();
    if (call.ok && payload?.completedDocumentUrl) {
      return json({ success: true, signedUrl: payload.completedDocumentUrl });
    }
    const detail = (payload?.error ?? (call.text || `status ${call.status}`)).slice(0, 300);
    return json({ error: `Rebuild failed: ${detail}` }, 502);
  }

  // action 'url'
  if (!requestRow?.completed_document_path) {
    return json({ success: true, assembled: false });
  }
  const { data: signed, error: signError } = await caller.client.storage
    .from("documents")
    .createSignedUrl(requestRow.completed_document_path, SIGNED_URL_TTL_SECONDS);
  if (signError || !signed?.signedUrl) {
    return json({ error: signError?.message ?? "Could not create signed URL" }, 500);
  }
  return json({ success: true, signedUrl: signed.signedUrl });
}

serve(handler);
