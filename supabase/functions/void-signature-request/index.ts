import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "@supabase/supabase-js";
import { corsHeaders, corsHeadersWithMethods as corsPreflightHeaders } from "../_shared/cors.ts";
import { checkRateLimit, sendRateLimitResponse } from "../_shared/rateLimiter.ts";
import { resolveUserByToken } from "../_shared/auth.ts";

// Initialize Supabase client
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

// Request body accepted by this endpoint
interface VoidSignatureRequestBody {
  requestId: string;
}

// Validate request body
const validateRequest = (request: VoidSignatureRequestBody) => {
  const { requestId } = request;
  if (!requestId) {
    return { valid: false, error: 'Missing required field: requestId' };
  }
  return { valid: true };
};

// Update signature request status to voided
const voidSignatureRequest = async (requestId: string, userId: string) => {
  // First, check if the user owns this signature request
  const { data: request, error: requestError } = await supabaseAdmin
    .from('signature_requests')
    .select('id, sender_id, status')
    .eq('id', requestId)
    .eq('sender_id', userId)
    .single();

  if (requestError) {
    throw new Error('Signature request not found or you do not have permission to void it');
  }

  // Check if the request is already completed or voided
  if (request.status === 'completed' || request.status === 'voided') {
    throw new Error('This signature request cannot be voided');
  }

  // Update the signature request status to voided
  const { error: updateError } = await supabaseAdmin
    .from('signature_requests')
    .update({
      status: 'voided',
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId)
    .eq('sender_id', userId);

  if (updateError) {
    throw new Error('Failed to void signature request: ' + updateError.message);
  }

  // Update all associated signature recipients status to voided
  const { error: recipientsError } = await supabaseAdmin
    .from('signature_recipients')
    .update({
      status: 'voided',
      updated_at: new Date().toISOString(),
    })
    .eq('signature_request_id', requestId);

  if (recipientsError) {
    console.error('Failed to update recipients:', recipientsError);
    // Continue even if recipients update fails
  }

  return { success: true, message: 'Signature request voided successfully' };
};

// Main handler
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

serve(async (req) => {
  const { pathname } = new URL(req.url);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsPreflightHeaders });
  }
  if (req.method === 'GET' && pathname === '/health') {
    return json({ status: 'ok' });
  }
  if (req.method !== 'POST' || pathname !== '/') {
    return json({ error: 'Not found' }, 404);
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

    // Check rate limiting (20 requests per minute per user)
    const rateLimitResult = await checkRateLimit(user.id, 20, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    const requestBody = await req.json();

    const validation = validateRequest(requestBody);
    if (!validation.valid) {
      return json({ error: validation.error }, 400);
    }

    const result = await voidSignatureRequest(requestBody.requestId, user.id);
    return json(result, 200);
  } catch (error) {
    console.error('Error voiding signature request:', error);
    return json({ error: (error as Error).message }, 500);
  }
});
