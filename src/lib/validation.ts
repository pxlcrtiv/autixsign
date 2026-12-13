// Form validation and sanitization utilities
import { z } from 'zod';
import { PASSWORD_POLICY } from './policy';

/**
 * Deterministic, dependency-free HTML sanitizer.
 *
 * DOMPurify is a no-op outside a browser/jsdom (it returns undefined in Node /
 * Edge Functions), which left server-side sanitization completely broken. This
 * allow-list transformer runs identically in every environment and is the
 * single source of truth for the security-critical stripping.
 */

// Tags that are stripped entirely (including their content is NOT removed, only
// the tags — but these are dangerous so we drop the whole element + contents).
const DANGEROUS_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'form',
]);

// Attributes that can carry executable/scripting payloads.
const DANGEROUS_ATTRS = /^(on\w+|href|src|style|data-|xlink:href)$/i;

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'b', 'i', 'u', 'blockquote', 'a', 'code', 'pre', 'hr', 'table',
  'thead', 'tbody', 'tr', 'th', 'td', 'small', 'sub', 'sup', 'mark',
]);

const SAFE_URL_PROTOCOLS = /^(https?:|mailto:|tel:|#|\/)/i;

// Strip dangerous tags entirely (tag + inner content kept only for text-bearing
// tags is not safe; we remove script/style/iframe content too).
function stripDangerousTags(html: string): string {
  let out = html;
  for (const tag of DANGEROUS_TAGS) {
    // opening + optional attributes, then content, then closing tag
    const re = new RegExp(`<${tag}[^>]*>[\\s\\S]*?</${tag}>`, 'gi');
    out = out.replace(re, '');
    // self-closing / unclosed variants
    out = out.replace(new RegExp(`<${tag}[^>]*/?>`, 'gi'), '');
  }
  return out;
}

function sanitizeHtmlAttributes(html: string): string {
  // Remove every attribute except safe ones on allowed tags, and neutralize
  // javascript:/data: URLs on href/src.
  return html.replace(
    /<(\/?)([a-zA-Z0-9]+)((?:\s+|\/)[^<>]*?)?\/?>/g,
    (_match, slash, tag, attrsRaw) => {
      const tagName = tag.toLowerCase();
      if (!ALLOWED_TAGS.has(tagName)) {
        // Drop disallowed tags but keep their text content.
        return '';
      }
      if (!attrsRaw || !attrsRaw.trim()) {
        return `<${slash}${tagName}>`;
      }
      const kept: string[] = [];
      const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>"']+))/g;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(attrsRaw)) !== null) {
        const name = (am[1] ?? '').toLowerCase();
        const value = am[3] ?? am[4] ?? am[5] ?? '';
        if (DANGEROUS_ATTRS.test(name)) {
          // Only allow safe protocols for href/src; strip everything else.
          const isUrlAttr = name === 'href' || name === 'src';
          if (isUrlAttr && !SAFE_URL_PROTOCOLS.test(value.trim())) {
            continue;
          }
          if (name === 'style') continue; // style can carry expressions
          if (name.startsWith('on')) continue; // any event handler
          if (name.startsWith('data-')) continue;
        }
        kept.push(`${name}="${value.replace(/"/g, '&quot;')}"`);
      }
      return `<${slash}${tagName}${kept.length ? ' ' + kept.join(' ') : ''}>`;
    }
  );
}

export const sanitizeInput = (input: string): string => {
  if (typeof input !== 'string') return '';
  // Strip all tags (input fields are plain text), then trim.
  return stripDangerousTags(input)
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '') // defang any stragglers
    .trim();
};

export const sanitizeEmail = (email: string): string => {
  // Basic email sanitization
  return email
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ''); // Remove all whitespace
};

export const sanitizeUrl = (url: string): string => {
  // Ensure URL has a proper protocol
  const sanitized = (url ?? '').trim();
  if (!/^https?:\/\//.test(sanitized)) {
    return '';
  }
  return sanitized;
};

export const sanitizePhoneNumber = (phone: string): string => {
  // Only allow numbers, spaces, hyphens, parentheses, and plus sign
  return phone.replace(/[^0-9\s\-+()]/g, '');
};

// Validation schemas using Zod
export const emailSchema = z
  .string()
  .min(1, { message: 'Email is required' })
  .email({ message: 'Invalid email format' })
  .transform(sanitizeEmail);

// ADR-0001: the gate and the strength meter derive from one PASSWORD_POLICY.
// The old `/[^A-Za-z0-9]/` accepted ANY non-alphanumeric (e.g. `§`) that the
// meter's allowlist rejects — both now use the same character set.
const escapeCharClass = (s: string): string => s.replace(/[\\^\-\]]/g, '\\$&');

const passwordComplexityRules: string[] = [];
if (PASSWORD_POLICY.requireLowercase) passwordComplexityRules.push('(?=.*[a-z])');
if (PASSWORD_POLICY.requireUppercase) passwordComplexityRules.push('(?=.*[A-Z])');
if (PASSWORD_POLICY.requireNumber) passwordComplexityRules.push('(?=.*\\d)');
if (PASSWORD_POLICY.requireSpecial) {
  passwordComplexityRules.push(`(?=.*[${escapeCharClass(PASSWORD_POLICY.specialChars)}])`);
}

export const passwordSchema = z
  .string()
  .min(PASSWORD_POLICY.minLength, {
    message: `Password must be at least ${PASSWORD_POLICY.minLength} characters`,
  })
  .max(PASSWORD_POLICY.maxLength, {
    message: `Password must be less than ${PASSWORD_POLICY.maxLength} characters`,
  })
  .regex(new RegExp(passwordComplexityRules.join('')), {
    message:
      'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character',
  });

export const nameSchema = z
  .string()
  .min(1, { message: 'Name is required' })
  .max(100, { message: 'Name must be less than 100 characters' })
  .regex(/^[\p{L}\p{M}\s\-'’.]+$/u, {
    message: 'Name can only contain letters (any language), spaces, hyphens, apostrophes, and periods'
  });

export const documentTitleSchema = z
  .string()
  .min(1, { message: 'Title is required' })
  .max(200, { message: 'Title must be less than 200 characters' });

export const signatureRequestSchema = z.object({
  documentId: z.string().uuid({ message: 'Valid document ID is required' }),
  title: z.string().min(1, 'Title is required').max(200, 'Title must be less than 200 characters'),
  recipients: z.array(
    z.object({
      email: emailSchema,
      name: nameSchema,
      role: z.enum(['signer', 'approver', 'cc'], {
        errorMap: () => ({ message: 'Invalid role selected' })
      })
    })
  ).min(1, { message: 'At least one recipient is required' }),
  message: z.string().max(1000, { message: 'Message must be less than 1000 characters' }).optional().nullable(),
  expiresAt: z.string().datetime({ message: 'Valid expiration date is required' })
});

// Validation function for forms

/**
 * Narrow a caught value to the ZodError thrown by `schema.parse(data)`.
 * Typing the error against the schema's output type `T` lets `format()` be
 * typed as `ZodFormattedError<T>` instead of `ZodFormattedError<unknown>`.
 */
const isSchemaError = <T extends object>(error: unknown): error is z.ZodError<T> =>
  error instanceof z.ZodError;

export const validateForm = <T extends object>(
  data: T,
  schema: z.ZodType<T>
): {
  success: boolean;
  data?: T;
  // `_form` is the shape returned when parsing failed for a non-Zod reason.
  errors?: z.ZodFormattedError<T> | { _form: { _errors: string[] } };
} => {
  try {
    const parsed = schema.parse(data);
    return { success: true, data: parsed };
  } catch (error) {
    if (isSchemaError<T>(error)) {
      return { success: false, errors: error.format() };
    }
    return { success: false, errors: { _form: { _errors: ['Validation failed'] } } };
  }
};

// Sanitize data function
export const sanitizeFormData = <T extends object>(data: T): T => {
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') {
      sanitized[key] = sanitizeInput(value);
    } else if (Array.isArray(value)) {
      sanitized[key] = value.map(item =>
        typeof item === 'string' ? sanitizeInput(item) : item
      );
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitizeFormData(value);
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized as T;
};

// Reusable validation hook for React components
export const useFormValidation = <T extends object>(
  schema: z.ZodType<T> & { shape: z.ZodRawShape }
) => {
  const validate = (data: T) => validateForm(data, schema);
  const sanitize = (data: T) => sanitizeFormData(data);
  
  return {
    validate,
    sanitize,
    validateField: (field: keyof z.ZodFormattedError<T> & string, value: unknown) => {
      // Create a temporary schema for individual field validation
      const fieldSchema = schema.shape[field];
      if (!fieldSchema) {
        return { success: false, errors: { [field]: { _errors: ['Invalid field'] } } };
      }

      try {
        fieldSchema.parse(value);
        return { success: true };
      } catch (error) {
        if (isSchemaError<T>(error)) {
          const formattedError = error.format();
          return { success: false, errors: { [field]: formattedError[field] } };
        }
        return { success: false, errors: { [field]: { _errors: ['Validation failed'] } } };
      }
    }
  };
};

// Sanitize HTML content for display — allow-list of tags/attrs, dangerous
// tags and event handlers removed, javascript:/data: URLs neutralized.
export const sanitizeHtml = (html: string): string => {
  if (typeof html !== 'string') return '';
  const stripped = stripDangerousTags(html);
  return sanitizeHtmlAttributes(stripped);
};

// XSS protection for content
export const safeString = (str: unknown): string => {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
};

export default {
  sanitizeInput,
  sanitizeEmail,
  sanitizeUrl,
  sanitizePhoneNumber,
  validateForm,
  sanitizeFormData,
  useFormValidation,
  emailSchema,
  passwordSchema,
  nameSchema,
  documentTitleSchema,
  signatureRequestSchema,
  sanitizeHtml,
  safeString
};