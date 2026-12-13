import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { upstashCommand } from "../_shared/upstash.ts";
import { corsHeadersWithMethods as corsPreflightHeaders } from "../_shared/cors.ts";


// Main handler function
const handler = async (req: Request) => {
  // Handle OPTIONS request for CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsPreflightHeaders });
  }

  try {
    // Authenticate using FUNCTION_SECRET
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace('Bearer ', '');
    const functionSecret = Deno.env.get('FUNCTION_SECRET');

    if (!functionSecret || token !== functionSecret) {
      return new Response(
        JSON.stringify({ error: 'Invalid authentication' }),
        { status: 401, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { pathname } = new URL(req.url);

    // Test Redis connection
    if (pathname === '/test-connection') {
      const redisUrl = Deno.env.get('UPSTASH_REDIS_REST_URL');
      const redisToken = Deno.env.get('UPSTASH_REDIS_REST_TOKEN');

      if (!redisUrl || !redisToken) {
        return new Response(
          JSON.stringify({ 
            success: false,
            error: 'Redis environment variables not configured',
            configured: false
          }),
          { status: 500, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const startTime = Date.now();

      try {
        // Test basic operations over the REST API (shared helper)
        const call = (command: unknown[]) =>
          upstashCommand(redisUrl, redisToken, command);
        const testKey = 'test:connection';
        const testValue = `test-${Date.now()}`;

        // Set a value
        await call(['set', testKey, testValue]);

        // Get the value back
        const retrievedValue = await call(['get', testKey]);

        // Delete the test key
        await call(['del', testKey]);

        const endTime = Date.now();
        const latency = endTime - startTime;

        return new Response(
          JSON.stringify({
            success: true,
            message: 'Redis connection successful',
            configured: true,
            latency: `${latency}ms`,
            operations: ['set', 'get', 'del'],
            retrievedValue,
            testValue
          }),
          { status: 200, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      } catch (error) {
        return new Response(
          JSON.stringify({
            success: false,
            error: error.message,
            configured: true,
            connected: false
          }),
          { status: 500, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Test rate limiting
    if (pathname === '/test-rate-limit') {
      const redisUrl = Deno.env.get('UPSTASH_REDIS_REST_URL');
      const redisToken = Deno.env.get('UPSTASH_REDIS_REST_TOKEN');

      if (!redisUrl || !redisToken) {
        return new Response(
          JSON.stringify({ 
            success: false,
            error: 'Redis environment variables not configured'
          }),
          { status: 500, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      try {
        const call = (command: unknown[]) =>
          upstashCommand(redisUrl, redisToken, command);

        const testIdentifier = `test:${Date.now()}`;
        const limit = 5;
        const window = 60;

        // Make multiple requests to test rate limiting
        const results = [];
        for (let i = 0; i < limit + 2; i++) {
          const now = Math.floor(Date.now() / 1000);
          const windowStart = now - window;
          const key = `ratelimit:${testIdentifier}`;

          // Remove old entries
          await call(['zremrangebyscore', key, 0, windowStart]);

          // Count current requests
          const count = Number((await call(['zcard', key])) ?? 0);

          if (count >= limit) {
            results.push({
              request: i + 1,
              allowed: false,
              remaining: 0,
              count
            });
          } else {
            // Add current request
            await call(['zadd', key, now, `${now}-${Math.random()}`]);
            await call(['expire', key, window]);

            results.push({
              request: i + 1,
              allowed: true,
              remaining: limit - count - 1,
              count: count + 1
            });
          }
        }

        // Clean up
        await call(['del', `ratelimit:${testIdentifier}`]);

        return new Response(
          JSON.stringify({
            success: true,
            message: 'Rate limiting test completed',
            testIdentifier,
            limit,
            window,
            results
          }),
          { status: 200, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      } catch (error) {
        return new Response(
          JSON.stringify({
            success: false,
            error: error.message
          }),
          { status: 500, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Health check endpoint
    if (pathname === '/health') {
      return new Response(
        JSON.stringify({ 
          status: 'ok',
          service: 'test-redis',
          version: '1.0.0'
        }),
        { headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Not found' }),
      { status: 404, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in test-redis function:', error);
    const message =
      typeof error === 'object' && error !== null && 'message' in error
        ? error.message
        : undefined;
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

serve(handler);