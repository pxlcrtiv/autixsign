import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { checkRateLimit, sendRateLimitResponse, getCachedData, setCachedData } from "../_shared/rateLimiter.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { authenticateCaller } from "../_shared/auth.ts";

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

    // Check rate limiting (30 requests per minute per admin)
    const rateLimitResult = await checkRateLimit(user.id, 30, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    // Try to get cached data (5 minute TTL)
    const cacheKey = `analytics:${user.id}`;
    const cachedData = await getCachedData(cacheKey);
    if (cachedData) {
      return new Response(JSON.stringify(cachedData), {
        headers: { ...corsHeaders, "Content-Type": "application/json", "X-Cache": "HIT" },
        status: 200,
      });
    }

    const { data: users, error: usersError } = await supabaseClient.rpc('get_daily_user_signups');
    const { data: documents, error: documentsError } = await supabaseClient.rpc('get_daily_document_stats');

    if (usersError || documentsError) {
      throw usersError || documentsError;
    }

    const result = { users, documents };

    // Cache the result for 5 minutes (300 seconds)
    await setCachedData(cacheKey, result, 300);

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json", "X-Cache": "MISS" },
      status: 200,
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
