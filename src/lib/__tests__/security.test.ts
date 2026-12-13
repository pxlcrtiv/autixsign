// Mock localStorage before importing security module
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString();
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    }
  };
})();

Object.defineProperty(global, 'localStorage', {
  value: localStorageMock
});

// Mock window object
Object.defineProperty(global, 'window', {
  value: {
    location: {
      protocol: 'https:',
      hostname: 'localhost'
    }
  },
  writable: true
});

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  generateCSRFToken,
  validateCSRFToken,
  checkRateLimit,
  isSessionValid,
  generateSecureToken,
  sanitizeInput,
  sanitizeEmail,
  checkPasswordStrength,
  isSecureContext,
  getSecurityFingerprint
} from '../security';

// The in-memory store the tests reset lives on the global object.
const globalRateLimitStore = global as typeof global & {
  rateLimitStore?: Map<string, unknown>;
};

describe('Security Module', () => {
  beforeEach(() => {
    // Reset rate limit store before each test
    if (typeof globalRateLimitStore.rateLimitStore === 'undefined') {
      globalRateLimitStore.rateLimitStore = new Map();
    } else {
      globalRateLimitStore.rateLimitStore.clear();
    }
    localStorageMock.clear();
  });

  afterEach(() => {
    localStorageMock.clear();
  });
  beforeEach(() => {
    // Reset rate limit store before each test
    if (typeof globalRateLimitStore.rateLimitStore === 'undefined') {
      globalRateLimitStore.rateLimitStore = new Map();
    } else {
      globalRateLimitStore.rateLimitStore.clear();
    }
  });

  describe('CSRF Protection', () => {
    it('should generate a CSRF token', () => {
      const token = generateCSRFToken();
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(token.length).toBeGreaterThan(0);
    });

    it('should generate unique CSRF tokens', () => {
      const token1 = generateCSRFToken();
      const token2 = generateCSRFToken();
      expect(token1).not.toBe(token2);
    });

    it('should validate matching CSRF tokens', () => {
      const token = generateCSRFToken();
      expect(validateCSRFToken(token, token)).toBe(true);
    });

    it('should reject mismatched CSRF tokens', () => {
      const token1 = generateCSRFToken();
      const token2 = generateCSRFToken();
      expect(validateCSRFToken(token1, token2)).toBe(false);
    });

    it('should reject empty CSRF tokens', () => {
      expect(validateCSRFToken('', 'token')).toBe(false);
      expect(validateCSRFToken('token', '')).toBe(false);
      expect(validateCSRFToken('', '')).toBe(false);
    });
  });

  describe('Rate Limiting', () => {
    it('should allow requests within limit', () => {
      const result = checkRateLimit('user1', 5, 60000);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(4);
    });

    it('should block requests exceeding limit', () => {
      const identifier = 'user2';
      const limit = 3;

      // Make requests up to limit
      for (let i = 0; i < limit; i++) {
        checkRateLimit(identifier, limit, 60000);
      }

      // Next request should be blocked
      const result = checkRateLimit(identifier, limit, 60000);
      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
    });

    it('should reset rate limit after window expires', () => {
      const identifier = 'user3';
      const limit = 2;
      const windowMs = 100; // 100ms

      // Make requests up to limit
      checkRateLimit(identifier, limit, windowMs);
      checkRateLimit(identifier, limit, windowMs);

      // Wait for window to expire
      return new Promise(resolve => setTimeout(resolve, 150))
        .then(() => {
          const result = checkRateLimit(identifier, limit, windowMs);
          expect(result.allowed).toBe(true);
        });
    });

    it('should track remaining requests correctly', () => {
      const identifier = 'user4';
      const limit = 5;

      const result1 = checkRateLimit(identifier, limit, 60000);
      expect(result1.remaining).toBe(4);

      const result2 = checkRateLimit(identifier, limit, 60000);
      expect(result2.remaining).toBe(3);
    });
  });

  describe('Session Management', () => {
    it('should validate a fresh session', () => {
      const now = Date.now();
      expect(isSessionValid(now)).toBe(true);
    });

    it('should invalidate expired sessions', () => {
      const thirtyMinutesAgo = Date.now() - (31 * 60 * 1000);
      expect(isSessionValid(thirtyMinutesAgo)).toBe(false);
    });

    it('should validate sessions within timeout', () => {
      const twentyMinutesAgo = Date.now() - (20 * 60 * 1000);
      expect(isSessionValid(twentyMinutesAgo)).toBe(true);
    });

    it('should handle string timestamps', () => {
      const now = new Date().toISOString();
      expect(isSessionValid(now)).toBe(true);
    });
  });

  describe('Token Generation', () => {
    it('should generate a secure token', () => {
      const token = generateSecureToken();
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(token.length).toBe(32);
    });

    it('should generate tokens of specified length', () => {
      const token16 = generateSecureToken(16);
      const token64 = generateSecureToken(64);
      expect(token16.length).toBe(16);
      expect(token64.length).toBe(64);
    });

    it('should generate unique tokens', () => {
      const token1 = generateSecureToken();
      const token2 = generateSecureToken();
      expect(token1).not.toBe(token2);
    });

    it('should generate alphanumeric tokens', () => {
      const token = generateSecureToken();
      const alphanumericRegex = /^[a-zA-Z0-9]+$/;
      expect(token).toMatch(alphanumericRegex);
    });
  });

  describe('Input Sanitization', () => {
    it('should remove HTML tags from input', () => {
      const input = '<script>alert("xss")</script>Hello';
      const sanitized = sanitizeInput(input);
      expect(sanitized).not.toContain('<script>');
      expect(sanitized).not.toContain('</script>');
      expect(sanitized).toContain('Hello');
    });

    it('should remove potentially dangerous characters', () => {
      const input = 'Test<>input';
      const sanitized = sanitizeInput(input);
      expect(sanitized).not.toContain('<');
      expect(sanitized).not.toContain('>');
    });

    it('should trim whitespace', () => {
      const input = '  Hello World  ';
      const sanitized = sanitizeInput(input);
      expect(sanitized).toBe('Hello World');
    });

    it('should handle empty input', () => {
      const sanitized = sanitizeInput('');
      expect(sanitized).toBe('');
    });

    it('should sanitize email addresses', () => {
      const email = '  TEST@EXAMPLE.COM  ';
      const sanitized = sanitizeEmail(email);
      expect(sanitized).toBe('test@example.com');
    });

    it('should normalize email consistently with validation module', () => {
      // Both modules must agree so emails match against Auth/DB.
      expect(sanitizeEmail('  TEST@EXAMPLE.COM  ')).toBe('test@example.com');
      expect(sanitizeEmail('test user@example.com')).toBe('testuser@example.com');
      expect(sanitizeEmail('')).toBe('');
    });
  });

  describe('Password Strength', () => {
    it('should score weak passwords correctly', () => {
      const result = checkPasswordStrength('weak');
      expect(result.score).toBeLessThan(5);
      expect(result.isStrong).toBe(false);
    });

    it('should score strong passwords correctly', () => {
      const result = checkPasswordStrength('Str0ng!P@ssw0rd');
      expect(result.score).toBe(5);
      expect(result.isStrong).toBe(true);
    });

    it('should provide feedback for missing requirements', () => {
      const result = checkPasswordStrength('weak');
      expect(result.feedback.length).toBeGreaterThan(0);
      expect(result.feedback).toContain('Password must be at least 8 characters long');
    });

    it('should validate minimum length requirement', () => {
      const result = checkPasswordStrength('Short1!');
      expect(result.feedback.some(f => f.includes('8 characters'))).toBe(true);
    });

    it('should validate uppercase requirement', () => {
      const result = checkPasswordStrength('lowercase123!');
      expect(result.feedback.some(f => f.includes('uppercase'))).toBe(true);
    });

    it('should validate lowercase requirement', () => {
      const result = checkPasswordStrength('UPPERCASE123!');
      expect(result.feedback.some(f => f.includes('lowercase'))).toBe(true);
    });

    it('should validate number requirement', () => {
      const result = checkPasswordStrength('NoNumbers!');
      expect(result.feedback.some(f => f.includes('number'))).toBe(true);
    });

    it('should validate special character requirement', () => {
      const result = checkPasswordStrength('NoSpecialChars123');
      expect(result.feedback.some(f => f.includes('special character'))).toBe(true);
    });
  });

  describe('Password Strength Policy Alignment', () => {
    it('requires a special character to be strong', () => {
      // ADR 0001: strong password requires upper, lower, digit AND special.
      expect(checkPasswordStrength('Str0ngPass').isStrong).toBe(false);
      expect(checkPasswordStrength('Str0ngP@ss').isStrong).toBe(true);
    });

    it('flags missing special character in feedback', () => {
      const result = checkPasswordStrength('NoSpecialChars123');
      expect(result.feedback.some(f => f.includes('special character'))).toBe(true);
    });
  });

  describe('Security Fingerprint', () => {
    it('produces a stable, non-negative 32-bit hash for the same input', () => {
      const a = getSecurityFingerprint();
      const b = getSecurityFingerprint();
      expect(a).toBe(b);
      // Well-formed hex (result of unsigned 32-bit hash).
      expect(a).toMatch(/^[0-9a-f]+$/);
    });
  });

  describe('Security Context Detection', () => {
    it('should detect secure context in browser with HTTPS', () => {
      // Mock window.location
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        value: { protocol: 'https:', hostname: 'example.com' },
        writable: true
      });

      expect(isSecureContext()).toBe(true);

      // Restore original location
      Object.defineProperty(window, 'location', {
        value: originalLocation,
        writable: true
      });
    });

    it('should detect secure context on localhost', () => {
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        value: { protocol: 'http:', hostname: 'localhost' },
        writable: true
      });

      expect(isSecureContext()).toBe(true);

      Object.defineProperty(window, 'location', {
        value: originalLocation,
        writable: true
      });
    });

    it('should return true in non-browser environment', () => {
      // In Node.js environment, should return true
      expect(isSecureContext()).toBe(true);
    });
  });
});