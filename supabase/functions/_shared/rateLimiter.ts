import { corsHeaders } from "./cors.ts";
import { upstashCommand } from "./upstash.ts";

/** Deno in the edge runtime, process.env under vitest (same as _shared/auth.ts). */
function envGet(key: string): string | undefined {
  const g = globalThis as {
    Deno?: { env: { get(k: string): string | undefined } };
    process?: { env: Record<string, string | undefined> };
  };
  return g.Deno?.env.get(key) ?? g.process?.env[key];
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  limit: number;
}

/**
 * Check if request is within rate limits using Redis-based sliding window
 *
 * @param identifier - Unique identifier (user_id or ip_address)
 * @param limit - Maximum allowed requests
 * @param window - Time window in seconds
 * @returns Rate limit result with allowed status and metadata
 */
export async function checkRateLimit(
  identifier: string,
  limit: number = 10,
  window: number = 60
): Promise<RateLimitResult> {
  const redisUrl = envGet('KV_REST_API_URL') || envGet('UPSTASH_REDIS_REST_URL');
  const redisToken = envGet('KV_REST_API_TOKEN') || envGet('UPSTASH_REDIS_REST_TOKEN');

  // If Redis is not configured, fail open (allow all requests)
  if (!redisUrl || !redisToken) {
    console.warn('Redis not configured, rate limiting disabled');
    return {
      allowed: true,
      remaining: limit,
      resetTime: Date.now() + window * 1000,
      limit
    };
  }

  try {
    const key = `ratelimit:${identifier}`;
    const now = Math.floor(Date.now() / 1000);
    const windowStart = now - window;
    const call = (command: unknown[]) => upstashCommand(redisUrl, redisToken, command);

    // Remove old entries (sliding window)
    await call(['zremrangebyscore', key, 0, windowStart]);

    // Count current requests in window
    const count = Number((await call(['zcard', key])) ?? 0);

    if (count >= limit) {
      // Get oldest timestamp for reset time calculation — REST returns a
      // flat [member, score, ...] array where the SDK returned objects
      const oldest = (await call(['zrange', key, 0, 0, 'WITHSCORES'])) as
        | Array<string | number>
        | null;
      const oldestScore = oldest && oldest.length >= 2 ? Number(oldest[1]) : NaN;
      const resetTime = Number.isFinite(oldestScore)
        ? Math.floor(oldestScore * 1000)
        : now * 1000;

      return {
        allowed: false,
        remaining: 0,
        resetTime,
        limit
      };
    }

    // Add current request to sorted set with timestamp as score
    await call(['zadd', key, now, `${now}-${Math.random()}`]);

    // Set expiration to prevent memory leaks
    await call(['expire', key, window]);

    return {
      allowed: true,
      remaining: limit - count - 1,
      resetTime: (now + window) * 1000,
      limit
    };
  } catch (error) {
    // Fail open if Redis is unavailable
    console.error('Rate limiting error:', error);
    return {
      allowed: true,
      remaining: limit,
      resetTime: Date.now() + window * 1000,
      limit
    };
  }
}

/**
 * Get client IP address from request headers
 *
 * @param req - Request object
 * @returns Client IP address
 */
export async function getClientIP(req: Request): Promise<string> {
  const forwarded = req.headers.get('x-forwarded-for');
  const realIP = req.headers.get('x-real-ip');
  const cfConnectingIP = req.headers.get('cf-connecting-ip');

  if (cfConnectingIP) {
    return cfConnectingIP;
  }

  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }

  if (realIP) {
    return realIP;
  }

  return 'unknown';
}

/**
 * Check request size against maximum allowed size
 *
 * @param req - Request object
 * @param maxSize - Maximum size in bytes (default: 5MB)
 * @returns Whether request size is acceptable
 */
export function checkRequestSize(req: Request, maxSize: number = 5 * 1024 * 1024): boolean {
  const contentLength = req.headers.get('content-length');

  if (contentLength) {
    const size = parseInt(contentLength);
    if (size > maxSize) {
      return false;
    }
  }

  return true;
}

/**
 * Minimal structural type for the Supabase client surface used here.
 * Defined locally so this shared module stays dependency-free for Deno.
 */
interface SupabaseAuthClient {
  auth: {
    getUser: (token: string) => Promise<{
      data: { user: { id: string } | null };
      error: { message: string } | null;
    }>;
  };
}

/**
 * Get user ID from request (if authenticated)
 *
 * @param req - Request object
 * @param supabase - Supabase client instance
 * @returns User ID or null
 */
export async function getUserId(req: Request, supabase: SupabaseAuthClient): Promise<string | null> {
  try {
    const authHeader = req.headers.get('Authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }

    const token = authHeader.substring(7);
    const user = await resolveUserByToken(token, supabase);

    return user?.id ?? null;
  } catch (error) {
    console.error('Error getting user ID:', error);
    return null;
  }
}

/**
 * Send rate limit exceeded response
 *
 * @param rateLimitResult - Rate limit result
 * @returns Response object with 429 status
 */
export function sendRateLimitResponse(rateLimitResult: RateLimitResult): Response {
  const retryAfter = Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000);

  return new Response(
    JSON.stringify({
      error: 'Rate limit exceeded',
      retryAfter,
      limit: rateLimitResult.limit,
      remaining: rateLimitResult.remaining
    }),
    {
      status: 429,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'X-RateLimit-Limit': rateLimitResult.limit.toString(),
        'X-RateLimit-Remaining': rateLimitResult.remaining.toString(),
        'X-RateLimit-Reset': rateLimitResult.resetTime.toString(),
        'Retry-After': retryAfter.toString()
      }
    }
  );
}

/**
 * Validate the declared request size against a cap (async contract the
 * callers already use: `{ valid }` → 413). Header-based, like
 * checkRequestSize — content-length is what an edge function can inspect
 * without consuming the body the handler still needs to parse.
 */
export async function validateRequestSize(
  req: Request,
  maxSize: number
): Promise<{ valid: boolean; size: number }> {
  const contentLength = req.headers.get('content-length');
  if (!contentLength) return { valid: true, size: 0 };
  const size = parseInt(contentLength, 10);
  if (Number.isNaN(size)) return { valid: true, size: 0 };
  return { valid: size <= maxSize, size };
}

/**
 * Best-effort JSON cache over the same Upstash REST endpoint (used by
 * get-analytics-data). Never throws: a cache outage must not fail the
 * route — no config or any error degrades to a miss / no-op.
 */
export async function getCachedData(key: string): Promise<unknown> {
  const redisUrl = envGet('KV_REST_API_URL') || envGet('UPSTASH_REDIS_REST_URL');
  const redisToken = envGet('KV_REST_API_TOKEN') || envGet('UPSTASH_REDIS_REST_TOKEN');
  if (!redisUrl || !redisToken) return null;
  try {
    const raw = await upstashCommand(redisUrl, redisToken, ['get', key]);
    if (typeof raw !== 'string') return null;
    return JSON.parse(raw);
  } catch (error) {
    console.error('getCachedData error:', error);
    return null;
  }
}

export async function setCachedData(
  key: string,
  value: unknown,
  ttlSeconds: number = 300
): Promise<void> {
  const redisUrl = envGet('KV_REST_API_URL') || envGet('UPSTASH_REDIS_REST_URL');
  const redisToken = envGet('KV_REST_API_TOKEN') || envGet('UPSTASH_REDIS_REST_TOKEN');
  if (!redisUrl || !redisToken) return;
  try {
    await upstashCommand(redisUrl, redisToken, [
      'set',
      key,
      JSON.stringify(value),
      'EX',
      ttlSeconds,
    ]);
  } catch (error) {
    console.error('setCachedData error:', error);
  }
}
