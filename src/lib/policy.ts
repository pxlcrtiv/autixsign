/**
 * Single source of truth for the password policy (ADR-0001).
 *
 * Lives in its own dependency-free module so both `security.checkPasswordStrength`
 * (the strength meter) and `validation.passwordSchema` (the signup gate) derive
 * from the same constant without import cycles.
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
