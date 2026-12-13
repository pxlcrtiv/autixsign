import { Redis } from "https://deno.land/x/upstash_redis@v1.19.3/mod.ts";
import { corsHeaders } from "./cors.ts";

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
  const redisUrl = Deno.env.get('KV_REST_API_URL') || Deno.env.get('UPSTASH_REDIS_REST_URL');
  const redisToken = Deno.env.get('KV_REST_API_TOKEN') || Deno.env.get('UPSTASH_REDIS_REST_TOKEN');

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
    const redis = new Redis({
      url: redisUrl,
      token: redisToken,
    });

    const key = `ratelimit:${identifier}`;
    const now = Math.floor(Date.now() / 1000);
    const windowStart = now - window;

    // Remove old entries (sliding window)
    await redis.zremrangebyscore(key, 0, windowStart);

    // Count current requests in window
    const count = await redis.zcard(key);

    if (count >= limit) {
      // Get oldest timestamp for reset time calculation
      const oldest = await redis.zrange(key, 0, 0, { withScores: true });
      const resetTime = oldest[0]?.score ? Math.floor(oldest[0].score * 1000) : now * 1000;

      return {
        allowed: false,
        remaining: 0,
        resetTime,
        limit
      };
    }

    // Add current request to sorted set with timestamp as score
    await redis.zadd(key, { score: now, member: `${now}-${Math.random()}` });

    // Set expiration to prevent memory leaks
    await redis.expire(key, window);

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