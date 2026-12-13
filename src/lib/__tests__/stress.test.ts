import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  sanitizeInput,
  sanitizeHtml,
  sanitizeEmail,
  emailSchema,
  passwordSchema,
  validateForm,
} from '../validation';
import {
  sanitizeEmail as secSanitizeEmail,
  checkPasswordStrength,
  generateSecureToken,
} from '../security';
import { rateLimiter, apiRateLimiter } from '../rateLimit';

const ADVERSARIAL = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<a href="javascript:alert(1)">x</a>',
  '<svg/onload=alert(1)>',
  '"><script>alert(1)</script>',
  '${alert(1)}',
  '{{7*7}}',
  '´÷áê',
  '"><iframe src="evil"></iframe>',
  '<style>body{display:none}</style>',
  '正常化テスト',
  'A'.repeat(100000),
];

describe('Stress: input sanitization', () => {
  it('never throws and never leaks script/event handlers across 10k adversarial inputs', () => {
    for (let i = 0; i < 10000; i++) {
      const payload = (ADVERSARIAL[i % ADVERSARIAL.length] ?? '') + i;
      const out = sanitizeInput(payload);
      expect(() => out).not.toThrow();
      expect(out.toLowerCase()).not.toContain('<script');
      expect(out.toLowerCase()).not.toContain('onerror');
      expect(out.toLowerCase()).not.toContain('javascript:');
    }
  });

  it('sanitizeHtml keeps no executable tags under load', () => {
    for (let i = 0; i < 5000; i++) {
      const out = sanitizeHtml(`<p>ok</p>${ADVERSARIAL[i % ADVERSARIAL.length]}<strong>end</strong>`);
      expect(out.toLowerCase()).not.toContain('<script');
      expect(out.toLowerCase()).not.toContain('onload');
      expect(out.toLowerCase()).not.toContain('<iframe');
    }
  });

  it('handles 100k-char input without blowing up', () => {
    const huge = '<b>' + 'a'.repeat(100000) + '</b><script>alert(1)</script>';
    const out = sanitizeInput(huge);
    expect(out.length).toBeLessThan(huge.length);
    expect(out.toLowerCase()).not.toContain('<script');
  });
});

describe('Stress: validation schemas', () => {
  it('emailSchema normalizes deterministically under load', () => {
    for (let i = 0; i < 10000; i++) {
      const email = `User${i}@Example.COM`;
      const res = emailSchema.parse(email);
      expect(res).toBe(`user${i}@example.com`);
    }
  });

  it('email + password schemas reject obviously bad input 100% of the time', () => {
    const badEmails = ['', 'a', 'a@', '@b', 'a b@c.com'];
    const badPasswords = ['short', 'NoSpecial1', 'alllowercase1!', 'ALLUPPER1!', '12345678!'];
    for (let i = 0; i < 2000; i++) {
      for (const e of badEmails) {
        expect(() => emailSchema.parse(e)).toThrow();
      }
      for (const p of badPasswords) {
        expect(() => passwordSchema.parse(p)).toThrow();
      }
    }
  });

  it('validateForm returns consistent shape for valid and invalid data', () => {
    const schema = z.object({ email: emailSchema, password: passwordSchema });
    for (let i = 0; i < 5000; i++) {
      const good = validateForm({ email: 'a@b.com', password: 'Str0ngP@ss' }, schema);
      expect(good.success).toBe(true);
      const bad = validateForm({ email: 'nope', password: 'x' }, schema);
      expect(bad.success).toBe(false);
      expect(bad.errors).toBeDefined();
    }
  });
});

describe('Stress: rate limiting', () => {
  it('allow then block exactly at the limit, repeated across many keys', async () => {
    for (let k = 0; k < 500; k++) {
      const key = `stress-key-${k}`;
      rateLimiter.reset(key);
      for (let i = 0; i < 5; i++) {
        const r = await rateLimiter.isAllowed(key, { maxRequests: 5, windowMs: 60000 });
        expect(r.allowed).toBe(true);
        expect(r.remaining).toBe(4 - i);
      }
      const blocked = await rateLimiter.isAllowed(key, { maxRequests: 5, windowMs: 60000 });
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
    }
  });

  it('apiRateLimiter stays bounded under 20k checks', async () => {
    for (let i = 0; i < 20000; i++) {
      const r = await apiRateLimiter.check(`endpoint-${i % 50}`);
      expect(typeof r.allowed).toBe('boolean');
    }
  });
});

describe('Stress: tokens & fingerprint', () => {
  it('generateSecureToken is unique and correctly sized across 10k calls', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10000; i++) {
      const t = generateSecureToken(32);
      expect(t.length).toBe(32);
      expect(seen.has(t)).toBe(false);
      seen.add(t);
    }
  });

  it('checkPasswordStrength score is stable and bounded', () => {
    for (let i = 0; i < 5000; i++) {
      const r = checkPasswordStrength(`Str0ngP@ss${i}`);
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(5);
      expect(typeof r.isStrong).toBe('boolean');
    }
  });
});

describe('Consistency: email normalization across modules', () => {
  it('validation.sanitizeEmail and security.sanitizeEmail agree for 5k samples', () => {
    for (let i = 0; i < 5000; i++) {
      const raw = `  User${i} Name @Example.COM  `;
      expect(sanitizeEmail(raw)).toBe(secSanitizeEmail(raw));
    }
  });
});
