// Shared CORS + security headers for every edge function (ticket #18).
//
// Five functions imported this file for months while it did not exist, and
// ten others kept private copies with drifting variants — one omitted
// `apikey`/`x-client-info` from Allow-Headers (breaking preflight), another
// bundled six security headers that must travel with every response. One
// module, one shape.

/** Base CORS headers — origin + the header set the Supabase client sends. */
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/** Base headers plus Allow-Methods, for functions that answer OPTIONS preflights. */
export const corsHeadersWithMethods = {
  ...corsHeaders,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

/** Response-hardening headers that travel together (CSP/nosniff/DENY/XSS/HSTS/referrer). */
export const securityHeaders = {
  "Content-Security-Policy": "default-src 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-XSS-Protection": "1; mode=block",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

/**
 * JSON Response with the layer's CORS headers (plus optional extras, e.g.
 * security headers). One definition instead of a copy per function.
 */
export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  });
}
