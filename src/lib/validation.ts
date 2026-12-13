// Form validation and sanitization utilities
import DOMPurify from 'dompurify';
import { z } from 'zod';

// Sanitization functions

// Strip HTML tags while keeping their inner text, then guarantee no angle
// brackets survive — the result can never be parsed as markup.
const stripMarkup = (input: string): string =>
  input.replace(/<\/?[a-zA-Z][^>]*>/g, '').replace(/[<>]/g, '');

export const sanitizeInput = (input: string): string =>
  stripMarkup(input).trim();

export const sanitizeEmail = (email: string): string => {
  // Basic email sanitization
  return email
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ''); // Remove all whitespace
};

export const sanitizeUrl = (url: string): string => {
  // Ensure URL has a proper protocol
  const sanitized = url.trim();
  if (!sanitized.match(/^https?:\/\//)) {
    return '';
  }
  return DOMPurify.sanitize(sanitized);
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

export const passwordSchema = z
  .string()
  .min(8, { message: 'Password must be at least 8 characters' })
  .max(128, { message: 'Password must be less than 128 characters' })
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Password must contain at least one uppercase letter, one lowercase letter, and one number'
  });

export const nameSchema = z
  .string()
  .min(1, { message: 'Name is required' })
  .max(100, { message: 'Name must be less than 100 characters' })
  .regex(/^[a-zA-Z\s\-'.]+$/, {
    message: 'Name can only contain letters, spaces, hyphens, apostrophes, and periods'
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
      // Plain strings keep surrounding whitespace (markup removal only).
      sanitized[key] = stripMarkup(value);
    } else if (Array.isArray(value)) {
      sanitized[key] = value.map(item =>
        typeof item === 'string' ? stripMarkup(item).trim() : item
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

// Sanitize HTML content for display
export const sanitizeHtml = (html: string): string => {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    ALLOWED_ATTR: []
  });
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