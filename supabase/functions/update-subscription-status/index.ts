import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { authenticateCaller } from "../_shared/auth.ts";
import { checkRateLimit, sendRateLimitResponse } from "../_shared/rateLimiter.ts";

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Shared auth preamble (ticket #19): identity from the caller's token,
    // client keeps this layer's service-role convention (ADR-0003).
    const caller = await authenticateCaller(req);
    if (!caller) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { user, client: supabaseClient } = caller;

    const { data: profile, error: profileError } = await supabaseClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profileError || profile?.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Check rate limiting (20 requests per minute per admin)
    const rateLimitResult = await checkRateLimit(user.id, 20, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    const { userId, newStatus } = await req.json();

    if (!userId || !newStatus) {
      return new Response(JSON.stringify({ error: 'userId and newStatus are required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { error: updateError } = await supabaseClient
      .from('profiles')
      .update({ subscription_status: newStatus })
      .eq('id', userId);

    if (updateError) {
      throw updateError;
    }

    // Log subscription status change in audit logs
    await supabaseClient.from('audit_logs').insert({
      action: 'subscription_status_updated',
      entity_type: 'user',
      entity_id: userId,
      user_id: user.id,
      details: JSON.stringify({
        oldStatus: 'unknown',
        newStatus,
        updatedBy: user.id
      })
    });

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
