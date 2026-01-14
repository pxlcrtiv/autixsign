# Production Deployment Plan
**Date:** January 14, 2026
**Project:** AutoSign Electronic Signature Platform
**Target:** Production Deployment
**Status:** Ready for Execution

---

## Executive Summary

This document outlines the complete production deployment plan for the AutoSign electronic signature platform. The plan addresses critical security vulnerabilities, implements production-grade rate limiting with Redis, and ensures all 18 edge functions are production-ready.

**Deployment Goal:** Complete production deployment in one day
**Team Size:** 1 developer
**Deployment Platform:** Vercel + Supabase

---

## Table of Contents

1. [Redis Setup Instructions](#1-redis-setup-instructions)
2. [Security Fixes for Edge Functions](#2-security-fixes-for-edge-functions)
3. [Implementation Priority Order](#3-implementation-priority-order)
4. [Deployment Steps](#4-deployment-steps)
5. [Rate Limiting Specifications](#5-rate-limiting-specifications)
6. [Testing & Validation](#6-testing--validation)
7. [Monitoring & Alerting](#7-monitoring--alerting)
8. [Rollback Plan](#8-rollback-plan)

---

## 1. Redis Setup Instructions

Since you don't have Redis set up yet, we'll use **Vercel KV** (Redis-compatible) which is ideal for Vercel deployment.

### 1.1 Create Vercel KV Database

**Step 1:** Go to Vercel Dashboard
- Navigate to your project
- Go to **Storage** tab
- Click **Create Database**
- Select **KV** (Redis-compatible)
- Choose region closest to your users

**Step 2:** Get Connection Details
- Copy the **REST API URL**
- Copy the **REST API Token**
- Copy the **REST API Read-Only Token** (optional)

### 1.2 Configure Environment Variables

Add these variables to your Vercel project environment:

```bash
# Vercel KV Configuration
KV_REST_API_URL="https://your-kv-url.kv.vercel-storage.com"
KV_REST_API_TOKEN="your-kv-token"
KV_REST_API_READ_ONLY_TOKEN="your-kv-read-only-token"
```

**To add in Vercel Dashboard:**
1. Go to **Settings** → **Environment Variables**
2. Add each variable with production scope
3. Redeploy after adding

### 1.3 Test Redis Connection

Create a test function to verify Redis connection:

```typescript
// /supabase/functions/test-redis/index.ts
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Redis } from "https://deno.land/x/upstash_redis@v1.19.3/mod.ts";

serve(async (req: Request) => {
  try {
    const redis = new Redis({
      url: Deno.env.get('KV_REST_API_URL')!,
      token: Deno.env.get('KV_REST_API_TOKEN')!,
    });

    // Test set and get
    await redis.set('test-key', 'test-value');
    const value = await redis.get('test-key');
    await redis.del('test-key');

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: 'Redis connection successful',
        testValue: value 
      }),
      { 
        headers: { 'Content-Type': 'application/json' },
        status: 200 
      }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error.message 
      }),
      { 
        headers: { 'Content-Type': 'application/json' },
        status: 500 
      }
    );
  }
});
```

**Deploy and test:**
```bash
supabase functions deploy test-redis
curl https://your-project.supabase.co/functions/v1/test-redis
```

### 1.4 Update .env.example

Add to `/Users/admin/Documents/autixsign-1/.env.example`:

```bash
# Redis/Rate Limiting Configuration (Vercel KV)
KV_REST_API_URL="https://your-kv-url.kv.vercel-storage.com"
KV_REST_API_TOKEN="your-kv-token"
KV_REST_API_READ_ONLY_TOKEN="your-kv-read-only-token"
```

---

## 2. Security Fixes for Edge Functions

### 2.1 Critical Security Issues Found

| Function | Issue | Severity | Impact |
|----------|-------|----------|--------|
| `process-pdf` | No authentication | CRITICAL | Anyone can process PDFs |
| `validate-signature` | No authentication | CRITICAL | Unrestricted API access |
| `get-latest-signing-token` | Testing function exposed | HIGH | Security risk in production |
| 14 functions | In-memory rate limiting | HIGH | Not production-ready |
| All functions | No request size limits | MEDIUM | DoS vulnerability |

### 2.2 Security Fix Implementation

#### Fix #1: Add Authentication to process-pdf

**File:** `/supabase/functions/process-pdf/index.ts`

**Changes Required:**
```typescript
// Add at the top of the file
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Add authentication middleware
async function authenticateRequest(req: Request) {
  const authHeader = req.headers.get('Authorization');
  const functionSecret = Deno.env.get('FUNCTION_SECRET');
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Unauthorized: Missing or invalid authorization header');
  }
  
  const token = authHeader.substring(7);
  if (token !== functionSecret) {
    throw new Error('Unauthorized: Invalid token');
  }
  
  return true;
}

// Add to main handler
serve(async (req: Request) => {
  try {
    // Authenticate first
    await authenticateRequest(req);
    
    // Check request size
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength) > 20 * 1024 * 1024) { // 20MB
      return new Response(
        JSON.stringify({ error: 'Request too large' }),
        { status: 413 }
      );
    }
    
    // Rest of the function...
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 401 }
    );
  }
});
```

#### Fix #2: Add Authentication to validate-signature

**File:** `/supabase/functions/validate-signature/index.ts`

**Changes Required:**
```typescript
// Add authentication middleware
async function authenticateRequest(req: Request) {
  const authHeader = req.headers.get('Authorization');
  const functionSecret = Deno.env.get('FUNCTION_SECRET');
  
  // Optional authentication for public verification
  // but log all attempts
  if (!authHeader) {
    console.log('Public verification attempt');
    return false; // Allow public access but log
  }
  
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Unauthorized: Invalid authorization header');
  }
  
  const token = authHeader.substring(7);
  if (token !== functionSecret) {
    throw new Error('Unauthorized: Invalid token');
  }
  
  return true;
}

// Add to main handler
serve(async (req: Request) => {
  try {
    const isAuthenticated = await authenticateRequest(req);
    
    // Check request size
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength) > 5 * 1024 * 1024) { // 5MB
      return new Response(
        JSON.stringify({ error: 'Request too large' }),
        { status: 413 }
      );
    }
    
    // Log verification attempt
    console.log('Signature verification attempt', {
      authenticated: isAuthenticated,
      timestamp: new Date().toISOString()
    });
    
    // Rest of the function...
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 401 }
    );
  }
});
```

#### Fix #3: Remove get-latest-signing-token

**Option 1:** Delete the function entirely
```bash
rm -rf /supabase/functions/get-latest-signing-token
```

**Option 2:** Add production check and authentication
```typescript
serve(async (req: Request) => {
  // Check if production
  const isProduction = Deno.env.get('DENO_DEPLOYMENT_ID') !== undefined;
  
  if (isProduction) {
    return new Response(
      JSON.stringify({ error: 'This function is not available in production' }),
      { status: 403 }
    );
  }
  
  // Rest of the function...
});
```

#### Fix #4: Implement Redis-based Rate Limiting

**Create shared rate limiter module:**

**File:** `/supabase/functions/_shared/rateLimiter.ts` (NEW)

```typescript
import { Redis } from "https://deno.land/x/upstash_redis@v1.19.3/mod.ts";

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  limit: number;
}

export async function checkRateLimit(
  identifier: string,
  limit: number = 10,
  window: number = 60
): Promise<RateLimitResult> {
  const redis = new Redis({
    url: Deno.env.get('KV_REST_API_URL')!,
    token: Deno.env.get('KV_REST_API_TOKEN')!,
  });

  const key = `ratelimit:${identifier}`;
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - window;

  try {
    // Remove old entries (sliding window)
    await redis.zremrangebyscore(key, 0, windowStart);

    // Count current requests in window
    const count = await redis.zcard(key);

    if (count >= limit) {
      // Get oldest timestamp for reset time
      const oldest = await redis.zrange(key, 0, 0, { withScores: true });
      const resetTime = oldest[0]?.score ? Math.floor(oldest[0].score * 1000) : now * 1000;

      return {
        allowed: false,
        remaining: 0,
        resetTime,
        limit
      };
    }

    // Add current request to sorted set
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
      resetTime: (now + window) * 1000,
      limit
    };
  }
}

export async function getClientIP(req: Request): Promise<string> {
  const forwarded = req.headers.get('x-forwarded-for');
  const realIP = req.headers.get('x-real-ip');
  
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  
  if (realIP) {
    return realIP;
  }
  
  return 'unknown';
}
```

**Update import map:**

**File:** `/supabase/functions/_shared/import_map.json`

```json
{
  "imports": {
    "rateLimiter": "./rateLimiter.ts",
    "verifyPaystackSignature": "./verifyPaystackSignature.ts"
  }
}
```

#### Fix #5: Add Request Size Limits

Add to all edge functions:

```typescript
// Check request size before processing
const MAX_REQUEST_SIZE = 5 * 1024 * 1024; // 5MB default

function checkRequestSize(req: Request, maxSize: number = MAX_REQUEST_SIZE): boolean {
  const contentLength = req.headers.get('content-length');
  
  if (contentLength) {
    const size = parseInt(contentLength);
    if (size > maxSize) {
      return false;
    }
  }
  
  return true;
}

// Usage in handler
if (!checkRequestSize(req, 5 * 1024 * 1024)) {
  return new Response(
    JSON.stringify({ error: 'Request too large' }),
    { status: 413 }
  );
}
```

---

## 3. Implementation Priority Order

### Phase 1: Critical Security Fixes (2 functions)
**Priority:** CRITICAL
**Estimated Time:** 2 hours

1. **process-pdf** - Add authentication, rate limiting, request size limits
2. **validate-signature** - Add authentication, rate limiting, request size limits

### Phase 2: High-Priority Functions (6 functions)
**Priority:** HIGH
**Estimated Time:** 3 hours

3. **generate-certificate** - Replace in-memory rate limiting with Redis
4. **generate-audit-trail** - Add rate limiting, caching
5. **paystack-webhook** - Add rate limiting, replay attack prevention
6. **complete-signature** - Replace in-memory rate limiting with Redis
7. **send-signature-request** - Add rate limiting, recipient limits
8. **legal-timestamp** - Add authentication, rate limiting

### Phase 3: Medium-Priority Functions (8 functions)
**Priority:** MEDIUM
**Estimated Time:** 4 hours

9. **get-analytics-data** - Add rate limiting, caching
10. **get-audit-logs** - Add rate limiting, pagination
11. **resend-signature-request** - Add rate limiting, cooldown
12. **send-reminder** - Add rate limiting, frequency limits
13. **subscription-checker** - Add monitoring, alerting
14. **update-subscription-status** - Add rate limiting, audit logging
15. **update-user-role** - Add rate limiting, audit logging, 2FA
16. **update-user-subscription** - Add rate limiting, audit logging

### Phase 4: Low-Priority Functions (2 functions)
**Priority:** LOW
**Estimated Time:** 1 hour

17. **void-signature-request** - Add rate limiting, audit logging
18. **get-latest-signing-token** - Remove from production

**Total Estimated Time:** 10 hours

---

## 4. Deployment Steps

### Step 1: Redis Setup (30 minutes)

1. Create Vercel KV database
2. Add environment variables to Vercel
3. Update `.env.example` file
4. Create and deploy `test-redis` function
5. Verify Redis connection

### Step 2: Create Shared Rate Limiter (1 hour)

1. Create `/supabase/functions/_shared/rateLimiter.ts`
2. Update `/supabase/functions/_shared/import_map.json`
3. Test rate limiter with test function
4. Verify Redis integration

### Step 3: Phase 1 - Critical Fixes (2 hours)

1. Update `process-pdf/index.ts`
2. Update `validate-signature/index.ts`
3. Deploy both functions
4. Test authentication and rate limiting

### Step 4: Phase 2 - High Priority (3 hours)

1. Update `generate-certificate/index.ts`
2. Update `generate-audit-trail/index.ts`
3. Update `paystack-webhook/index.ts`
4. Update `complete-signature/index.ts`
5. Update `send-signature-request/index.ts`
6. Update `legal-timestamp/index.ts`
7. Deploy all functions
8. Test each function

### Step 5: Phase 3 - Medium Priority (4 hours)

1. Update `get-analytics-data/index.ts`
2. Update `get-audit-logs/index.ts`
3. Update `resend-signature-request/index.ts`
4. Update `send-reminder/index.ts`
5. Update `subscription-checker/index.ts`
6. Update `update-subscription-status/index.ts`
7. Update `update-user-role/index.ts`
8. Update `update-user-subscription/index.ts`
9. Deploy all functions
10. Test each function

### Step 6: Phase 4 - Low Priority (1 hour)

1. Update `void-signature-request/index.ts`
2. Remove or secure `get-latest-signing-token`
3. Deploy final functions

### Step 7: Frontend Integration (2 hours)

1. Update `/src/lib/security.ts` with Redis rate limiting
2. Update environment configuration
3. Test frontend integration
4. Verify all API calls work

### Step 8: Deployment to Production (1 hour)

1. Run final tests
2. Deploy frontend to Vercel
3. Deploy all edge functions to Supabase
4. Verify production deployment

### Step 9: Monitoring Setup (30 minutes)

1. Set up error monitoring (Sentry or similar)
2. Set up log aggregation
3. Configure alerts for critical errors
4. Test alerting system

### Step 10: Final Validation (30 minutes)

1. Run smoke tests
2. Verify all critical flows work
3. Check error logs
4. Verify rate limiting works
5. Document deployment

**Total Deployment Time:** 15.5 hours

---

## 5. Rate Limiting Specifications

### Rate Limiting Strategy

We'll use **sliding window rate limiting** with Redis sorted sets. This provides:
- Accurate rate limiting across distributed systems
- Automatic cleanup of old entries
- Precise remaining count calculation
- Reset time calculation

### Rate Limits by Function

| Function | Rate Limit | Window | Identifier | Priority |
|----------|------------|--------|------------|----------|
| **process-pdf** | 5 req/min | 60s | user_id | CRITICAL |
| **validate-signature** | 50 req/min | 60s | ip_address | CRITICAL |
| **generate-certificate** | 5 req/min | 60s | user_id | HIGH |
| **generate-audit-trail** | 10 req/min | 60s | user_id | HIGH |
| **paystack-webhook** | 100 req/min | 60s | global | HIGH |
| **complete-signature** | 20 req/min | 60s | ip_address | HIGH |
| **send-signature-request** | 20 req/min | 60s | user_id | HIGH |
| **legal-timestamp** | 50 req/min | 60s | ip_address | HIGH |
| **get-analytics-data** | 30 req/min | 60s | user_id | MEDIUM |
| **get-audit-logs** | 20 req/min | 60s | user_id | MEDIUM |
| **resend-signature-request** | 10 req/min | 60s | user_id | MEDIUM |
| **send-reminder** | 30 req/min | 60s | user_id | MEDIUM |
| **subscription-checker** | 10 req/min | 60s | global | MEDIUM |
| **update-subscription-status** | 20 req/min | 60s | user_id | MEDIUM |
| **update-user-role** | 10 req/min | 60s | user_id | MEDIUM |
| **update-user-subscription** | 10 req/min | 60s | user_id | MEDIUM |
| **void-signature-request** | 20 req/min | 60s | user_id | LOW |

### Rate Limiting Implementation Pattern

```typescript
import { checkRateLimit, getClientIP } from "../_shared/rateLimiter.ts";

// In your edge function handler
serve(async (req: Request) => {
  try {
    // Get identifier (user_id or ip_address)
    const userId = await getUserId(req); // Your auth logic
    const ip = await getClientIP(req);
    
    // Check rate limit
    const rateLimitResult = await checkRateLimit(
      userId || ip, // Use user_id if available, else IP
      10, // limit
      60 // window in seconds
    );
    
    if (!rateLimitResult.allowed) {
      return new Response(
        JSON.stringify({ 
          error: 'Rate limit exceeded',
          retryAfter: Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)
        }),
        { 
          status: 429,
          headers: {
            'X-RateLimit-Limit': rateLimitResult.limit.toString(),
            'X-RateLimit-Remaining': rateLimitResult.remaining.toString(),
            'X-RateLimit-Reset': rateLimitResult.resetTime.toString(),
            'Retry-After': Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000).toString()
          }
        }
      );
    }
    
    // Process request...
    
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500 }
    );
  }
});
```

### Rate Limiting Headers

All rate-limited responses should include:

```http
X-RateLimit-Limit: 10
X-RateLimit-Remaining: 5
X-RateLimit-Reset: 1736851200000
Retry-After: 30
```

### Redis Key Structure

```
ratelimit:user_123                    # User-based rate limit
ratelimit:192.168.1.1                # IP-based rate limit
ratelimit:global:paystack-webhook     # Global rate limit
```

### Redis Data Structure

Using **Redis Sorted Sets (ZSET)** for sliding window:

```
ZSET: ratelimit:user_123
Score (timestamp)  Member
1736851200.123456  1736851200.123456
1736851201.234567  1736851201.234567
1736851202.345678  1736851202.345678
```

**Operations:**
1. `ZREMRANGEBYSCORE key 0 window_start` - Remove old entries
2. `ZCARD key` - Count current entries
3. `ZADD key score member` - Add new entry
4. `EXPIRE key window` - Set expiration

---

## 6. Testing & Validation

### 6.1 Pre-Deployment Testing

**Unit Tests:**
```bash
# Run existing tests
bun test

# Run security tests
bun test src/lib/__tests__/security.test.ts
bun test src/lib/__tests__/validation.test.ts
```

**Integration Tests:**
```typescript
// Test rate limiting
async function testRateLimiting() {
  const redis = new Redis({
    url: Deno.env.get('KV_REST_API_URL')!,
    token: Deno.env.get('KV_REST_API_TOKEN')!,
  });
  
  // Test basic rate limiting
  for (let i = 0; i < 15; i++) {
    const result = await checkRateLimit('test-user', 10, 60);
    console.log(`Request ${i + 1}:`, result);
  }
  
  // Should fail after 10 requests
}

// Test authentication
async function testAuthentication() {
  const response = await fetch('https://your-project.supabase.co/functions/v1/process-pdf', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer invalid-token',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ test: 'data' })
  });
  
  console.log('Authentication test:', response.status);
  // Should return 401
}
```

### 6.2 Smoke Tests

**Critical Flow Tests:**

1. **Document Upload & Signing**
   ```bash
   # Upload document
   curl -X POST https://your-project.supabase.co/functions/v1/send-signature-request \
     -H "Authorization: Bearer YOUR_JWT_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{
       "document_url": "https://example.com/document.pdf",
       "recipients": [{"email": "test@example.com"}]
     }'
   
   # Sign document
   curl -X POST https://your-project.supabase.co/functions/v1/complete-signature \
     -H "Content-Type: application/json" \
     -d '{"signature_id": "xxx", "signature_data": "xxx"}'
   
   # Generate certificate
   curl -X POST https://your-project.supabase.co/functions/v1/generate-certificate \
     -H "Authorization: Bearer YOUR_JWT_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"signature_id": "xxx"}'
   ```

2. **Rate Limiting Test**
   ```bash
   # Send 15 requests (should fail after 10)
   for i in {1..15}; do
     curl -X POST https://your-project.supabase.co/functions/v1/send-signature-request \
       -H "Authorization: Bearer YOUR_JWT_TOKEN" \
       -H "Content-Type: application/json" \
       -d '{"document_url": "test.pdf", "recipients": [{"email": "test@example.com"}]}'
     echo "Request $i completed"
   done
   ```

3. **Authentication Test**
   ```bash
   # Test without authentication (should fail)
   curl -X POST https://your-project.supabase.co/functions/v1/process-pdf \
     -H "Content-Type: application/json" \
     -d '{"test": "data"}'
   
   # Test with invalid token (should fail)
   curl -X POST https://your-project.supabase.co/functions/v1/process-pdf \
     -H "Authorization: Bearer invalid-token" \
     -H "Content-Type: application/json" \
     -d '{"test": "data"}'
   ```

### 6.3 Performance Tests

**Load Testing:**
```bash
# Install autocannon
npm install -g autocannon

# Test generate-certificate endpoint
autocannon -c 10 -d 30 \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"signature_id": "xxx"}' \
  https://your-project.supabase.co/functions/v1/generate-certificate
```

### 6.4 Security Tests

**SQL Injection Test:**
```bash
curl -X POST https://your-project.supabase.co/functions/v1/send-signature-request \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"document_url": "https://example.com/doc.pdf?id=1 OR 1=1", "recipients": [{"email": "test@example.com"}]}'
```

**XSS Test:**
```bash
curl -X POST https://your-project.supabase.co/functions/v1/send-signature-request \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"document_url": "https://example.com/doc.pdf", "recipients": [{"email": "<script>alert(1)</script>@example.com"}]}'
```

### 6.5 Validation Checklist

- [ ] Redis connection successful
- [ ] All 18 edge functions deployed
- [ ] Authentication working on all protected functions
- [ ] Rate limiting working on all functions
- [ ] Request size limits enforced
- [ ] Input validation working
- [ ] Error handling working
- [ ] Security headers present
- [ ] CORS headers configured
- [ ] Logging working
- [ ] Monitoring configured
- [ ] Alerts configured
- [ ] Smoke tests passing
- [ ] Performance tests passing
- [ ] Security tests passing

---

## 7. Monitoring & Alerting

### 7.1 Error Monitoring

**Recommended Tools:**
- **Sentry** - Error tracking and performance monitoring
- **LogRocket** - Session replay and error tracking
- **Datadog** - Comprehensive monitoring (if budget allows)

**Sentry Integration:**

```typescript
// Add to each edge function
import * as Sentry from "https://deno.land/x/sentry_deno@7.77.0/index.ts";

Sentry.init({
  dsn: Deno.env.get('SENTRY_DSN'),
  environment: Deno.env.get('DENO_DEPLOYMENT_ID') ? 'production' : 'development',
  tracesSampleRate: 1.0,
});

// Wrap your handler
serve(async (req: Request) => {
  try {
    // Your code...
  } catch (error) {
    Sentry.captureException(error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500 }
    );
  }
});
```

### 7.2 Log Aggregation

**Vercel Logs:**
- Access logs available in Vercel dashboard
- Real-time log streaming
- Log search and filtering

**Supabase Logs:**
- Edge function logs in Supabase dashboard
- Database query logs
- Real-time log streaming

### 7.3 Metrics to Monitor

**Security Metrics:**
- Failed authentication attempts
- Rate limit violations
- Unauthorized access attempts
- Invalid input attempts
- Suspicious activity patterns

**Performance Metrics:**
- Function execution time
- Error rate
- Request rate
- Response time (p50, p95, p99)
- Memory usage

**Business Metrics:**
- Documents signed
- Certificates generated
- Active users
- Subscription status changes

### 7.4 Alerting Rules

**Critical Alerts (Immediate):**
- Error rate > 5% for 5 minutes
- Authentication failure rate > 10% for 5 minutes
- Rate limit violations > 100/minute for 5 minutes
- Function execution time > 30 seconds

**High Priority Alerts (Within 1 hour):**
- Error rate > 1% for 15 minutes
- Function execution time > 10 seconds
- Redis connection failures

**Medium Priority Alerts (Daily):**
- Error rate > 0.1% for 1 hour
- Unusual traffic patterns
- Slow query warnings

### 7.5 Alerting Configuration

**Slack Integration:**

```typescript
// Add to edge functions
async function sendSlackAlert(message: string, level: 'critical' | 'high' | 'medium') {
  const webhookUrl = Deno.env.get('SLACK_WEBHOOK_URL');
  
  if (!webhookUrl) return;
  
  const color = level === 'critical' ? 'danger' : level === 'high' ? 'warning' : 'good';
  
  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: `🚨 ${level.toUpperCase()}: ${message}`,
      attachments: [{
        color: color,
        fields: [
          { title: 'Time', value: new Date().toISOString(), short: true },
          { title: 'Environment', value: Deno.env.get('DENO_DEPLOYMENT_ID') ? 'production' : 'development', short: true }
        ]
      }]
    })
  });
}

// Usage
try {
  // Your code...
} catch (error) {
  await sendSlackAlert(`Error in function: ${error.message}`, 'critical');
  Sentry.captureException(error);
}
```

---

## 8. Rollback Plan

### 8.1 Rollback Triggers

**Immediate Rollback:**
- Security vulnerability discovered
- Data corruption or loss
- Critical functionality broken
- Unauthorized access detected
- Payment processing failures

**Rollback After Investigation:**
- High error rate (> 10%)
- Performance degradation (> 50% slower)
- User complaints (> 50 in 1 hour)

### 8.2 Rollback Procedure

**Frontend Rollback (Vercel):**

```bash
# View deployment history
vercel list

# Rollback to previous deployment
vercel rollback <deployment-url>

# Or redeploy previous commit
git checkout <previous-commit-hash>
vercel --prod
```

**Edge Functions Rollback (Supabase):**

```bash
# View function deployments
supabase functions list

# Redeploy previous version
git checkout <previous-commit-hash>
supabase functions deploy <function-name>

# Or restore from backup (if available)
supabase db restore <backup-file>
```

**Redis Rollback:**

```bash
# If Redis configuration causes issues, rate limiting will fail open
# No rollback needed - functions will continue to work without rate limiting

# To reset rate limits:
# Connect to Redis and delete all rate limit keys
redis-cli --url $KV_REST_API_URL --token $KV_REST_API_TOKEN
> DEL ratelimit:*
```

### 8.3 Rollback Testing

**Test Rollback Procedure:**

1. Deploy a test function with intentional bug
2. Verify bug manifests
3. Rollback to previous version
4. Verify functionality restored
5. Document rollback time

### 8.4 Rollback Checklist

- [ ] Identify issue and severity
- [ ] Notify team (if applicable)
- [ ] Determine rollback strategy
- [ ] Execute rollback
- [ ] Verify functionality restored
- [ ] Monitor for additional issues
- [ ] Document incident
- [ ] Schedule fix for root cause

---

## 9. Post-Deployment Tasks

### 9.1 Immediate (First Hour)

1. **Monitor Error Logs**
   - Check for critical errors
   - Verify no security issues
   - Confirm rate limiting working

2. **Verify Core Functionality**
   - Test document upload
   - Test document signing
   - Test certificate generation
   - Test audit trail generation

3. **Check Performance**
   - Monitor response times
   - Check error rates
   - Verify rate limiting not blocking legitimate traffic

### 9.2 Short-term (First 24 Hours)

1. **Monitor Metrics**
   - Track error rates
   - Monitor performance metrics
   - Watch for unusual patterns

2. **User Feedback**
   - Monitor support channels
   - Collect user feedback
   - Address issues promptly

3. **Security Monitoring**
   - Review authentication logs
   - Check for suspicious activity
   - Verify rate limiting effectiveness

### 9.3 Medium-term (First Week)

1. **Performance Optimization**
   - Analyze slow queries
   - Optimize bottlenecks
   - Improve caching

2. **Security Review**
   - Conduct security audit
   - Review access logs
   - Update security policies

3. **Documentation**
   - Update deployment documentation
   - Document any issues found
   - Create troubleshooting guide

### 9.4 Long-term (First Month)

1. **Feature Enhancements**
   - Implement requested features
   - Improve user experience
   - Add new capabilities

2. **Scaling Preparation**
   - Plan for increased traffic
   - Optimize for scale
   - Implement additional caching

3. **Compliance**
   - Ensure compliance with regulations
   - Conduct security audit
   - Update documentation

---

## 10. Environment Variables Checklist

### Required Environment Variables

**Production Secrets (Already Ready):**
```bash
# Supabase Configuration
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
SUPABASE_ANON_KEY=your-anon-key

# Security Secrets
SIGNATURE_SECRET=your-signature-secret
FUNCTION_SECRET=your-function-secret

# Payment Configuration
PAYSTACK_PUBLIC_KEY=your-paystack-public-key
PAYSTACK_SECRET_KEY=your-paystack-secret-key

# Email Configuration
RESEND_API_KEY=your-resend-api-key
```

**New Variables (Need to Add):**
```bash
# Redis/Rate Limiting Configuration (Vercel KV)
KV_REST_API_URL=https://your-kv-url.kv.vercel-storage.com
KV_REST_API_TOKEN=your-kv-token
KV_REST_API_READ_ONLY_TOKEN=your-kv-read-only-token

# Monitoring Configuration (Optional)
SENTRY_DSN=https://your-sentry-dsn@sentry.io/project-id
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/xxx

# Vercel Configuration
VERCEL_TOKEN=your-vercel-token
VERCEL_ORG_ID=your-org-id
VERCEL_PROJECT_ID=your-project-id
```

### Environment Variable Setup

**Vercel Dashboard:**
1. Go to **Settings** → **Environment Variables**
2. Add each variable with **Production** scope
3. Click **Save**
4. Redeploy after adding variables

**Supabase Dashboard:**
1. Go to **Edge Functions** → **Settings**
2. Add environment variables
3. Click **Save**
4. Functions will automatically pick up new variables

---

## 11. Success Criteria

### Deployment Success Criteria

- [ ] All 18 edge functions deployed without errors
- [ ] Redis connection successful
- [ ] Rate limiting working on all functions
- [ ] Authentication working on all protected functions
- [ ] No critical errors in logs
- [ ] All smoke tests passing
- [ ] Performance metrics within acceptable range
- [ ] Security tests passing
- [ ] Monitoring and alerting configured
- [ ] Rollback plan tested

### Production Readiness Criteria

- [ ] All critical security vulnerabilities fixed
- [ ] Rate limiting implemented with Redis
- [ ] Authentication and authorization working
- [ ] Input validation on all functions
- [ ] Request size limits enforced
- [ ] Error handling comprehensive
- [ ] Logging comprehensive
- [ ] Monitoring and alerting active
- [ ] Documentation complete
- [ ] Team trained on operations

---

## 12. Timeline

### Deployment Timeline (January 14, 2026)

| Time | Task | Duration |
|------|------|----------|
| 09:00 - 09:30 | Redis Setup | 30 min |
| 09:30 - 10:30 | Create Shared Rate Limiter | 1 hour |
| 10:30 - 12:30 | Phase 1: Critical Fixes | 2 hours |
| 12:30 - 13:30 | Lunch Break | 1 hour |
| 13:30 - 16:30 | Phase 2: High Priority | 3 hours |
| 16:30 - 17:30 | Phase 3: Medium Priority (Part 1) | 1 hour |
| 17:30 - 18:30 | Phase 3: Medium Priority (Part 2) | 1 hour |
| 18:30 - 19:30 | Phase 4: Low Priority | 1 hour |
| 19:30 - 20:00 | Dinner Break | 30 min |
| 20:00 - 20:30 | Frontend Integration | 30 min |
| 20:30 - 21:00 | Testing & Validation | 30 min |
| 21:00 - 21:30 | Production Deployment | 30 min |
| 21:30 - 22:00 | Monitoring Setup | 30 min |
| 22:00 - 22:30 | Final Validation | 30 min |

**Total Deployment Time:** 13.5 hours

---

## 13. Resources

### Documentation

- **Supabase Edge Functions:** https://supabase.com/docs/guides/functions
- **Vercel KV:** https://vercel.com/docs/storage/vercel-kv
- **Redis Sorted Sets:** https://redis.io/docs/data-types/sorted-sets/
- **Rate Limiting Best Practices:** https://cloud.google.com/architecture/rate-limiting-strategies-techniques

### Tools

- **Supabase CLI:** `npm install -g supabase`
- **Vercel CLI:** `npm install -g vercel`
- **Redis CLI:** `npm install -g ioredis-cli`

### Support

- **Supabase Discord:** https://discord.gg/supabase
- **Vercel Support:** https://vercel.com/support
- **Upstash Discord:** https://discord.gg/wYJ2QGw

---

## 14. Conclusion

This deployment plan provides a comprehensive roadmap for making the AutoSign platform production-ready. By following this plan systematically, you'll:

1. **Fix all critical security vulnerabilities**
2. **Implement production-grade rate limiting with Redis**
3. **Secure all 18 edge functions**
4. **Deploy to production with confidence**
5. **Monitor and maintain the system effectively**

**Key Success Factors:**
- Follow the phases in order
- Test thoroughly at each step
- Monitor closely after deployment
- Have rollback plan ready
- Document everything

**Estimated Completion:** January 14, 2026, 22:30

**Next Steps:**
1. Review this plan
2. Set up Redis (Vercel KV)
3. Begin Phase 1 implementation
4. Execute deployment steps
5. Monitor and validate

---

**Document Version:** 1.0
**Last Updated:** January 14, 2026
**Status:** Ready for Execution
**Next Review:** After deployment completion

---

## Appendix A: Function Templates

### A.1 Standard Edge Function Template

```typescript
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkRateLimit, getClientIP } from "../_shared/rateLimiter.ts";

serve(async (req: Request) => {
  try {
    // 1. Authentication
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401 }
      );
    }
    
    const token = authHeader.substring(7);
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid token' }),
        { status: 401 }
      );
    }
    
    // 2. Rate Limiting
    const userId = user.id;
    const ip = await getClientIP(req);
    const rateLimitResult = await checkRateLimit(userId || ip, 10, 60);
    
    if (!rateLimitResult.allowed) {
      return new Response(
        JSON.stringify({ 
          error: 'Rate limit exceeded',
          retryAfter: Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)
        }),
        { 
          status: 429,
          headers: {
            'X-RateLimit-Limit': rateLimitResult.limit.toString(),
            'X-RateLimit-Remaining': rateLimitResult.remaining.toString(),
            'X-RateLimit-Reset': rateLimitResult.resetTime.toString(),
            'Retry-After': Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000).toString()
          }
        }
      );
    }
    
    // 3. Request Size Check
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength) > 5 * 1024 * 1024) {
      return new Response(
        JSON.stringify({ error: 'Request too large' }),
        { status: 413 }
      );
    }
    
    // 4. Process Request
    const { method, url } = req;
    const body = await req.json();
    
    // Your business logic here...
    
    // 5. Return Response
    return new Response(
      JSON.stringify({ success: true, data: result }),
      { 
        headers: { 
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
        },
        status: 200 
      }
    );
    
  } catch (error) {
    console.error('Error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500 }
    );
  }
});
```

### A.2 Webhook Function Template

```typescript
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkRateLimit } from "../_shared/rateLimiter.ts";
import { verifyPaystackSignature } from "../_shared/verifyPaystackSignature.ts";

serve(async (req: Request) => {
  try {
    // 1. Verify Signature
    const signature = req.headers.get('x-paystack-signature');
    if (!signature) {
      return new Response(
        JSON.stringify({ error: 'Missing signature' }),
        { status: 401 }
      );
    }
    
    const body = await req.text();
    const isValid = await verifyPaystackSignature(body, signature);
    
    if (!isValid) {
      return new Response(
        JSON.stringify({ error: 'Invalid signature' }),
        { status: 401 }
      );
    }
    
    // 2. Rate Limiting (global for webhooks)
    const rateLimitResult = await checkRateLimit('global:webhook', 100, 60);
    
    if (!rateLimitResult.allowed) {
      return new Response(
        JSON.stringify({ error: 'Rate limit exceeded' }),
        { status: 429 }
      );
    }
    
    // 3. Request Size Check
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength) > 1 * 1024 * 1024) {
      return new Response(
        JSON.stringify({ error: 'Request too large' }),
        { status: 413 }
      );
    }
    
    // 4. Parse and Process Webhook
    const eventData = JSON.parse(body);
    
    // Check for duplicate events
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    
    const { data: existingEvent } = await supabase
      .from('webhook_events')
      .select('id')
      .eq('event_id', eventData.id)
      .single();
    
    if (existingEvent) {
      return new Response(
        JSON.stringify({ message: 'Event already processed' }),
        { status: 200 }
      );
    }
    
    // Process event...
    
    // Log event
    await supabase.from('webhook_events').insert({
      event_id: eventData.id,
      event_type: eventData.event,
      payload: eventData,
      processed_at: new Date().toISOString()
    });
    
    return new Response(
      JSON.stringify({ success: true }),
      { status: 200 }
    );
    
  } catch (error) {
    console.error('Webhook error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500 }
    );
  }
});
```

---

**End of Deployment Plan**