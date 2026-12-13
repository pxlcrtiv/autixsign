import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  sanitizeInput,
  sanitizeEmail,
  sanitizeUrl,
  sanitizePhoneNumber,
  emailSchema,
  passwordSchema,
  nameSchema,
  documentTitleSchema,
  signatureRequestSchema,
  validateForm,
  sanitizeFormData,
  useFormValidation,
  sanitizeHtml,
  safeString
} from '../validation';

describe('Validation Module', () => {
  describe('Input Sanitization', () => {
    it('should remove HTML tags', () => {
      const input = '<script>alert("xss")</script>Hello';
      const sanitized = sanitizeInput(input);
      expect(sanitized).not.toContain('<script>');
      expect(sanitized).not.toContain('</script>');
    });

    it('should remove angle brackets', () => {
      const input = 'Test <input> value';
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
      expect(sanitizeInput('')).toBe('');
    });

    it('should sanitize email addresses', () => {
      expect(sanitizeEmail('  TEST@EXAMPLE.COM  ')).toBe('test@example.com');
      expect(sanitizeEmail('test user@example.com')).toBe('testuser@example.com');
    });

    it('should sanitize URLs', () => {
      expect(sanitizeUrl('  https://example.com  ')).toBe('https://example.com');
      expect(sanitizeUrl('http://example.com')).toBe('http://example.com');
      expect(sanitizeUrl('ftp://example.com')).toBe('');
      expect(sanitizeUrl('example.com')).toBe('');
    });

    it('should sanitize phone numbers', () => {
      expect(sanitizePhoneNumber('(123) 456-7890')).toBe('(123) 456-7890');
      expect(sanitizePhoneNumber('+1 123-456-7890')).toBe('+1 123-456-7890');
      expect(sanitizePhoneNumber('123-456-7890 ext. 123')).toBe('123-456-7890  123');
      expect(sanitizePhoneNumber('abc@123')).toBe('123');
    });
  });

  describe('Email Schema', () => {
    it('should validate valid emails', () => {
      expect(() => emailSchema.parse('test@example.com')).not.toThrow();
      expect(() => emailSchema.parse('user.name+tag@domain.co.uk')).not.toThrow();
    });

    it('should reject invalid emails', () => {
      expect(() => emailSchema.parse('invalid')).toThrow();
      expect(() => emailSchema.parse('test@')).toThrow();
      expect(() => emailSchema.parse('@example.com')).toThrow();
      expect(() => emailSchema.parse('')).toThrow();
    });

    it('should sanitize emails', () => {
      const result = emailSchema.parse('test@example.com');
      expect(result).toBe('test@example.com');
    });
  });

  describe('Password Schema', () => {
    it('should validate strong passwords', () => {
      expect(() => passwordSchema.parse('Str0ngP@ss')).not.toThrow();
      expect(() => passwordSchema.parse('MyP@ssw0rd123')).not.toThrow();
    });

    it('should reject weak passwords', () => {
      expect(() => passwordSchema.parse('weak')).toThrow();
      expect(() => passwordSchema.parse('nouppercase1')).toThrow();
      expect(() => passwordSchema.parse('NOLOWERCASE1')).toThrow();
      expect(() => passwordSchema.parse('NoNumbers!')).toThrow();
    });

    it('should enforce minimum length', () => {
      expect(() => passwordSchema.parse('Short1!')).toThrow();
    });

    it('should require a special character (ADR 0001)', () => {
      expect(() => passwordSchema.parse('Str0ngPass')).toThrow();
      expect(() => passwordSchema.parse('Str0ngP@ss')).not.toThrow();
    });

    it('rejects non-allowlisted special characters (ADR 0001: gate matches meter)', () => {
      // `§` is non-alphanumeric but NOT in PASSWORD_POLICY.specialChars —
      // the old regex accepted it while the strength meter rejected it.
      expect(() => passwordSchema.parse('Str0ngP\u00a7ss')).toThrow();
      expect(() => passwordSchema.parse('Str0ngP@ss')).not.toThrow();
    });

    it('should enforce maximum length', () => {
      const longPassword = 'A' + 'a'.repeat(126) + '1!';
      expect(() => passwordSchema.parse(longPassword)).toThrow();
    });
  });

  describe('Name Schema', () => {
    it('should validate valid names', () => {
      expect(() => nameSchema.parse('John Doe')).not.toThrow();
      expect(() => nameSchema.parse("O'Connor")).not.toThrow();
      expect(() => nameSchema.parse('Mary-Jane')).not.toThrow();
      expect(() => nameSchema.parse('Dr. Smith')).not.toThrow();
      // international names must pass (spec review of #24)
      expect(() => nameSchema.parse('José García')).not.toThrow();
      expect(() => nameSchema.parse('李雷')).not.toThrow();
    });

    it('should reject invalid names', () => {
      expect(() => nameSchema.parse('')).toThrow();
      expect(() => nameSchema.parse('John123')).toThrow();
      expect(() => nameSchema.parse('John@Doe')).toThrow();
      expect(() => nameSchema.parse('A'.repeat(101))).toThrow();
    });
  });

  describe('Document Title Schema', () => {
    it('should validate valid titles', () => {
      expect(() => documentTitleSchema.parse('Contract')).not.toThrow();
      expect(() => documentTitleSchema.parse('My Document Title')).not.toThrow();
      expect(() => documentTitleSchema.parse('2024-01-01 Report')).not.toThrow();
    });

    it('should reject invalid titles', () => {
      expect(() => documentTitleSchema.parse('')).toThrow();
      expect(() => documentTitleSchema.parse('A'.repeat(201))).toThrow();
    });
  });

  describe('Signature Request Schema', () => {
    it('should validate valid signature requests', () => {
      const validRequest = {
        documentId: '123e4567-e89b-12d3-a456-426614174000',
        title: 'Contract Signature',
        recipients: [
          { email: 'test@example.com', name: 'John Doe', role: 'signer' as const }
        ],
        message: 'Please sign this document',
        expiresAt: new Date(Date.now() + 86400000).toISOString()
      };

      expect(() => signatureRequestSchema.parse(validRequest)).not.toThrow();
    });

    it('should require at least one recipient', () => {
      const invalidRequest = {
        documentId: '123e4567-e89b-12d3-a456-426614174000',
        title: 'Contract Signature',
        recipients: [],
        message: 'Please sign this document',
        expiresAt: new Date(Date.now() + 86400000).toISOString()
      };

      expect(() => signatureRequestSchema.parse(invalidRequest)).toThrow();
    });

    it('should validate recipient roles', () => {
      const validRoles = ['signer', 'approver', 'cc'] as const;
      validRoles.forEach(role => {
        const request = {
          documentId: '123e4567-e89b-12d3-a456-426614174000',
          title: 'Contract',
          recipients: [{ email: 'test@example.com', name: 'Test', role }],
          message: '',
          expiresAt: new Date(Date.now() + 86400000).toISOString()
        };
        expect(() => signatureRequestSchema.parse(request)).not.toThrow();
      });
    });

    it('should reject invalid recipient roles', () => {
      const invalidRequest = {
        documentId: '123e4567-e89b-12d3-a456-426614174000',
        title: 'Contract',
        recipients: [{ email: 'test@example.com', name: 'Test', role: 'invalid' as const }],
        message: '',
        expiresAt: new Date(Date.now() + 86400000).toISOString()
      };

      expect(() => signatureRequestSchema.parse(invalidRequest)).toThrow();
    });
  });

  describe('Form Validation', () => {
    it('should validate valid form data', () => {
      const data = {
        email: 'test@example.com',
        password: 'Str0ngP@ss'
      };

      const schema = z.object({
        email: emailSchema,
        password: passwordSchema
      });

      const result = validateForm(data, schema);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should return errors for invalid form data', () => {
      const data = {
        email: 'invalid',
        password: 'weak'
      };

      const schema = z.object({
        email: emailSchema,
        password: passwordSchema
      });

      const result = validateForm(data, schema);
      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
    });
  });

  describe('Form Data Sanitization', () => {
    it('should sanitize string values', () => {
      const data = {
        name: '<script>alert("xss")</script>John',
        email: '  TEST@EXAMPLE.COM  '
      };

      const sanitized = sanitizeFormData(data);
      expect(sanitized.name).not.toContain('<script>');
      // Script block is removed entirely (incl. its inert text) — no payload leaks.
      expect(sanitized.name).toBe('John');
      expect(sanitized.name).not.toContain('alert');
      // Form sanitization trims surrounding whitespace.
      expect(sanitized.email).toBe('TEST@EXAMPLE.COM');
    });

    it('should sanitize arrays of strings', () => {
      const data = {
        tags: ['<script>alert(1)</script>tag1', '  tag2  ']
      };

      const sanitized = sanitizeFormData(data);
      expect(sanitized.tags[0]).not.toContain('<script>');
      expect(sanitized.tags[1]).toBe('tag2');
    });

    it('should sanitize nested objects', () => {
      const data = {
        user: {
          name: '<b>John</b>',
          email: '  TEST@EXAMPLE.COM  '
        }
      };

      const sanitized = sanitizeFormData(data);
      expect(sanitized.user.name).toBe('John');
      expect(sanitized.user.email).toBe('TEST@EXAMPLE.COM');
    });
  });

  describe('Form Validation Hook', () => {
    it('should provide validate and sanitize functions', () => {
      const schema = z.object({
        email: emailSchema
      });

      const { validate, sanitize } = useFormValidation(schema);
      expect(validate).toBeDefined();
      expect(sanitize).toBeDefined();
    });

    it('should validate individual fields', () => {
      const schema = z.object({
        email: emailSchema,
        name: nameSchema
      });

      const { validateField } = useFormValidation(schema);
      
      const validResult = validateField('email', 'test@example.com');
      expect(validResult.success).toBe(true);

      const invalidResult = validateField('email', 'invalid');
      expect(invalidResult.success).toBe(false);
    });
  });

  describe('HTML Sanitization', () => {
    it('should sanitize HTML content', () => {
      const html = '<p>Hello</p><script>alert("xss")</script><strong>World</strong>';
      const sanitized = sanitizeHtml(html);
      expect(sanitized).not.toContain('<script>');
      expect(sanitized).toContain('<p>');
      expect(sanitized).toContain('<strong>');
    });

    it('should only allow allowed tags', () => {
      const html = '<p>Allowed</p><div>Not Allowed</div><strong>Allowed</strong>';
      const sanitized = sanitizeHtml(html);
      expect(sanitized).toContain('<p>');
      expect(sanitized).not.toContain('<div>');
      expect(sanitized).toContain('<strong>');
    });
  });

  describe('Safe String', () => {
    it('should escape HTML entities', () => {
      const str = '<script>alert("xss")</script>';
      const safe = safeString(str);
      expect(safe).not.toContain('<script>');
      expect(safe).toContain('&lt;');
      expect(safe).toContain('&gt;');
    });

    it('should escape special characters', () => {
      expect(safeString('&')).toBe('&amp;');
      expect(safeString('"')).toBe('&quot;');
      expect(safeString("'")).toBe('&#x27;');
      expect(safeString('/')).toBe('&#x2F;');
    });

    it('should handle non-string input', () => {
      expect(safeString(123)).toBe('');
      expect(safeString(null)).toBe('');
      expect(safeString(undefined)).toBe('');
    });
  });
});