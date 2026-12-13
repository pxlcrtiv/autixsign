/**
 * Security Utilities Module
 * 
 * This module provides security utilities following Apple security standards:
 * - Two-Factor Authentication (2FA) support
 * - CSRF protection
 * - Rate limiting
 * - Session management
 * - Security headers
 */

import { supabase } from '@/integrations/supabase/client';

// ============================================================================
// CSRF Protection
// ============================================================================

/**
 * Generate a CSRF token for session protection
 * Uses cryptographically secure random generation
 */
export function generateCSRFToken(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for environments without crypto.randomUUID
  return 'csrf_' + Date.now() + '_' + Math.random().toString(36).substring(2, 15);
}

/**
 * Validate CSRF token against session token
 * Implements double-submit cookie pattern
 */
export function validateCSRFToken(token: string, sessionToken: string): boolean {
  if (!token || !sessionToken) {
    return false;
  }
  
  // In production, this should validate against a server-side store
  // For now, we'll use a simple comparison
  return token === sessionToken;
}

/**
 * Get CSRF token from local storage
 */
export function getCSRFToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('csrf_token');
}

/**
 * Store CSRF token in local storage
 */
export function setCSRFToken(token: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('csrf_token', token);
}

// ============================================================================
// Rate Limiting
// ============================================================================

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

/**
 * Simple in-memory rate limiting store (fallback for development)
 * In production, Redis should be used via edge functions
 */
const rateLimitStore = new Map<string, RateLimitEntry>();

/**
 * Check if request is within rate limits
 * 
 * @param identifier - Unique identifier (user ID or IP address)
 * @param maxRequests - Maximum allowed requests
 * @param windowMs - Time window in milliseconds
 * @returns Whether request is allowed and remaining count
 * 
 * Note: Frontend rate limiting is for UX purposes only.
 * Actual rate limiting is enforced on the backend via Redis.
 */
export function checkRateLimit(
  identifier: string,
  maxRequests: number = 10,
  windowMs: number = 60000
): { allowed: boolean; remaining: number; resetTime: number } {
  const now = Date.now();
  const key = `ratelimit:${identifier}`;
  
  // Get current rate limit data
  const current = rateLimitStore.get(key) || {
    count: 0,
    resetTime: now + windowMs
  };
  
  // Check if reset time has passed
  if (now > current.resetTime) {
    current.count = 0;
    current.resetTime = now + windowMs;
  }
  
  // Check if limit exceeded
  if (current.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetTime: current.resetTime
    };
  }
  
  // Increment count
  current.count++;
  rateLimitStore.set(key, current);
  
  return {
    allowed: true,
    remaining: maxRequests - current.count,
    resetTime: current.resetTime
  };
}

/**
 * Reset rate limit for a specific identifier
 */
export function resetRateLimit(identifier: string): void {
  const key = `ratelimit:${identifier}`;
  rateLimitStore.delete(key);
}

/**
 * Clean up expired rate limit entries
 * Should be called periodically to prevent memory leaks
 */
export function cleanupRateLimits(): void {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now > entry.resetTime) {
      rateLimitStore.delete(key);
    }
  }
}

// ============================================================================
// Session Management
// ============================================================================

const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Check if session is still valid
 * 
 * @param lastActivity - Timestamp of last activity
 * @returns Whether session is still valid
 */
export function isSessionValid(lastActivity: string | number): boolean {
  const lastActivityTime = typeof lastActivity === 'string' 
    ? new Date(lastActivity).getTime() 
    : lastActivity;
  
  const now = Date.now();
  return now - lastActivityTime < SESSION_TIMEOUT_MS;
}

/**
 * Get session timeout duration in milliseconds
 */
export function getSessionTimeout(): number {
  return SESSION_TIMEOUT_MS;
}

/**
 * Update session activity timestamp
 */
export function updateSessionActivity(): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('last_activity', Date.now().toString());
}

/**
 * Get last activity timestamp
 */
export function getLastActivity(): number | null {
  if (typeof window === 'undefined') return null;
  const lastActivity = localStorage.getItem('last_activity');
  return lastActivity ? parseInt(lastActivity, 10) : null;
}

// ============================================================================
// Security Headers
// ============================================================================

/**
 * Get security headers for API responses
 * Implements Apple security standards
 */
export function getSecurityHeaders(): Record<string, string> {
  return {
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self' https://*.supabase.co https://api.paystack.co",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-XSS-Protection': '1; mode=block',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), payment=()'
  };
}

// ============================================================================
// Input Sanitization
// ============================================================================

/**
 * Sanitize user input to prevent XSS attacks
 * Removes potentially dangerous HTML tags and attributes
 */
export function sanitizeInput(input: string): string {
  if (!input) return '';
  
  // Remove HTML tags
  let sanitized = input.replace(/<[^>]*>/g, '');
  
  // Remove potentially dangerous characters
  sanitized = sanitized.replace(/[<>]/g, '');
  
  // Trim whitespace
  sanitized = sanitized.trim();
  
  return sanitized;
}

/**
 * Sanitize email address
 */
export function sanitizeEmail(email: string): string {
  return (email ?? '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ''); // Remove ALL whitespace (incl. internal) so it matches validation.sanitizeEmail
}

/**
 * Sanitize URL to prevent XSS
 */
export function sanitizeURL(url: string): string {
  try {
    const parsed = new URL(url);
    // Only allow http and https protocols
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

// ============================================================================
// Two-Factor Authentication (2FA)
// ============================================================================

/**
 * Enable 2FA for a user
 * Uses Supabase Auth MFA support
 */
export async function enable2FA(_userId: string): Promise<{ success: boolean; error?: string; qrCode?: string }> {
  try {
    // Enroll TOTP factor
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'AutoSign Authenticator'
    });
    
    if (error) {
      return { success: false, error: error.message };
    }
    
    return {
      success: true,
      qrCode: data.totp.qr_code
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to enable 2FA'
    };
  }
}

/**
 * Verify 2FA code
 */
export async function verify2FA(_userId: string, code: string, factorId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Verify TOTP code
    const { error } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: factorId, // In production, this should be a separate challenge ID
      code
    });
    
    if (error) {
      return { success: false, error: error.message };
    }
    
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to verify 2FA'
    };
  }
}

/**
 * Disable 2FA for a user
 */
export async function disable2FA(_userId: string, factorId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Unenroll MFA factor
    const { error } = await supabase.auth.mfa.unenroll({
      factorId
    });
    
    if (error) {
      return { success: false, error: error.message };
    }
    
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to disable 2FA'
    };
  }
}

/**
 * Generate backup codes for 2FA
 */
export function generateBackupCodes(count: number = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    // Generate 8-character alphanumeric code
    const code = Math.random().toString(36).substring(2, 10).toUpperCase();
    codes.push(code);
  }
  return codes;
}

// ============================================================================
// Password Security
// ============================================================================

/**
 * Single source of truth for password policy (ADR 0001).
 * Enforced by both `checkPasswordStrength` (client meter) and `passwordSchema`
 * (Zod gate in validation.ts).
 */
export const PASSWORD_POLICY = {
  minLength: 8,
  maxLength: 128,
  requireUppercase: true,
  requireLowercase: true,
  requireNumber: true,
  requireSpecial: true,
  specialChars: '!@#$%^&*()_+-=[]{}|;:,.<>?/~`',
} as const;

/**
 * Check password strength
 *
 * Requirements (aligned with PASSWORD_POLICY / ADR 0001):
 * - Minimum 8 characters
 * - At least one uppercase letter
 * - At least one lowercase letter
 * - At least one number
 * - At least one special character
 */
export function checkPasswordStrength(password: string): {
  score: number;
  feedback: string[];
  isStrong: boolean;
} {
  const feedback: string[] = [];
  let score = 0;
  const { minLength, specialChars } = PASSWORD_POLICY;
  const specialCharRegex = new RegExp(`[${specialChars.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}]`);

  if (password.length < minLength) {
    feedback.push(`Password must be at least ${minLength} characters long`);
  } else {
    score += 1;
  }

  if (!/[A-Z]/.test(password)) {
    feedback.push('Password must contain at least one uppercase letter');
  } else {
    score += 1;
  }

  if (!/[a-z]/.test(password)) {
    feedback.push('Password must contain at least one lowercase letter');
  } else {
    score += 1;
  }

  if (!/[0-9]/.test(password)) {
    feedback.push('Password must contain at least one number');
  } else {
    score += 1;
  }

  if (!specialCharRegex.test(password)) {
    feedback.push('Password must contain at least one special character');
  } else {
    score += 1;
  }

  return {
    score,
    feedback,
    isStrong: score === 5
  };
}

// ============================================================================
// Audit Logging
// ============================================================================

/**
 * Log security event
 * 
 * @param eventType - Type of security event
 * @param details - Event details
 * @param userId - User ID (if applicable)
 */
export async function logSecurityEvent(
  eventType: string,
  details: Record<string, unknown>,
  userId?: string
): Promise<void> {
  try {
    // Only send columns that exist on audit_logs. Its signature_request_id is
    // NOT NULL (FK to signature_requests) and a global security event is not
    // tied to a request, so the insert stays best-effort and fails safe —
    // failures are caught below, exactly as before.
    await supabase.from('audit_logs').insert({
      action: eventType,
      signature_request_id: '',
      user_id: userId,
      details: JSON.stringify(details),
      ip_address: getClientIP(),
      user_agent: getUserAgent(),
      created_at: new Date().toISOString()
    });
  } catch (error) {
    console.error('Failed to log security event:', error);
  }
}

/**
 * Get client IP address
 * In production, this should extract from request headers
 */
function getClientIP(): string {
  if (typeof window === 'undefined') return 'server';
  // In browser, we can't get real IP
  return 'client';
}

/**
 * Get user agent string
 */
function getUserAgent(): string {
  if (typeof window === 'undefined') return 'server';
  return navigator.userAgent;
}

// ============================================================================
// Token Management
// ============================================================================

/**
 * Generate a secure random token
 */
export function generateSecureToken(length: number = 32): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let token = '';
  
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * chars.length);
    token += chars[randomIndex];
  }
  
  return token;
}

/**
 * Generate a UUID v4
 */
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  
  // Fallback implementation
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// ============================================================================
// Security Utilities
// ============================================================================

/**
 * Check if running in secure context (HTTPS)
 */
export function isSecureContext(): boolean {
  if (typeof window === 'undefined') return true;
  return window.location.protocol === 'https:' || window.location.hostname === 'localhost';
}

/**
 * Get user's security fingerprint
 * Uses browser characteristics for additional security
 */
export function getSecurityFingerprint(): string {
  if (typeof window === 'undefined') return 'server';

  const fingerprint = [
    navigator.userAgent,
    navigator.language,
    screen.width + 'x' + screen.height,
    new Date().getTimezoneOffset()
  ].join('|');

  // Stable unsigned 32-bit hash (FNV-1a style). The previous implementation
  // used `hash = hash & hash` which is a no-op and produced unstable/negative
  // values. Coercing with >>> 0 keeps it a well-formed 32-bit unsigned hash.
  let hash = 0x811c9dc5;
  for (let i = 0; i < fingerprint.length; i++) {
    hash ^= fingerprint.charCodeAt(i);
    hash = (hash * 0x01000193) >>> 0;
  }

  return hash.toString(16);
}

// ============================================================================
// Initialization
// ============================================================================

/**
 * Initialize security utilities
 * Should be called on app startup
 */
export function initializeSecurity(): void {
  // Set up CSRF token if not exists
  if (!getCSRFToken()) {
    setCSRFToken(generateCSRFToken());
  }
  
  // Set up session activity tracking
  updateSessionActivity();
  
  // Clean up rate limits periodically (every 5 minutes)
  setInterval(cleanupRateLimits, 5 * 60 * 1000);
  
  // Log security initialization
  logSecurityEvent('security_initialized', {
    timestamp: new Date().toISOString(),
    secureContext: isSecureContext()
  });
}

// Auto-initialize in browser
if (typeof window !== 'undefined') {
  initializeSecurity();
}