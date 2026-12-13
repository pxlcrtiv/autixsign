/**
 * Single source of truth for the password policy (ADR-0001).
 *
 * Dependency-free so `checkPasswordStrength` (the signup meter, below) and
 * `validation.passwordSchema` (the signup gate) both derive from this one
 * constant without import cycles (ADR-0001).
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
 * Check password strength (ADR-0001: derives from PASSWORD_POLICY above —
 * moved here from security.ts in ticket #24 so the gate, the meter, and the
 * constant live in one module).
 */
// Requirements: upper, lower, digit, special, and the policy minimum length.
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
