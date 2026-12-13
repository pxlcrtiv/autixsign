// Shared CORS headers for every edge function (ticket #18).
//
// Five functions imported this file for months while it did not exist, and
// ten others kept private copies with drifting variants — one of them
// omitted `apikey`/`x-client-info` from Allow-Headers, which breaks preflight
// for any client sending those headers. One module, one shape.

/** Base CORS headers — origin + the header set the Supabase client sends. */
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
} as const;

/** Base headers plus Allow-Methods, for functions that answer OPTIONS preflights. */
export const corsHeadersWithMethods = {
  ...corsHeaders,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
} as const;
