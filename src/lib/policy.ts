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
  const specialCharRegex = new RegExp(
    `[${PASSWORD_POLICY.specialChars.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}]`
  );

  const {
    minLength,
    requireUppercase,
    requireLowercase,
    requireNumber,
    requireSpecial,
  } = PASSWORD_POLICY;

  // Every rule derives from its policy flag (ADR-0001: flipping a flag in
  // PASSWORD_POLICY moves the gate and the meter together).
  const satisfied = (required: boolean, ok: boolean, message: string) => {
    if (!required || ok) {
      score += 1;
    } else {
      feedback.push(message);
    }
  };

  satisfied(
    true,
    password.length >= minLength,
    `Password must be at least ${minLength} characters long`
  );
  satisfied(requireUppercase, /[A-Z]/.test(password), 'Password must contain at least one uppercase letter');
  satisfied(requireLowercase, /[a-z]/.test(password), 'Password must contain at least one lowercase letter');
  satisfied(requireNumber, /[0-9]/.test(password), 'Password must contain at least one number');
  satisfied(requireSpecial, specialCharRegex.test(password), 'Password must contain at least one special character');

  const withinMaxLength = password.length <= PASSWORD_POLICY.maxLength;
  if (!withinMaxLength) {
    feedback.push(`Password must be at most ${PASSWORD_POLICY.maxLength} characters long`);
  }

  return {
    score,
    feedback,
    // Mirrors the gate exactly: a password the schema rejects can never
    // read as "Strong" in the meter (ADR-0001).
    isStrong: score === 5 && withinMaxLength
  };
}
