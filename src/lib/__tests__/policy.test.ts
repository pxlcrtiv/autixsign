import { describe, it, expect } from 'vitest';
import { checkPasswordStrength } from '../policy';

// Ticket #24: checkPasswordStrength moved here from security.ts — its only
// dependency is PASSWORD_POLICY (ADR-0001: gate and meter derive from the
// same constant), and it is now wired into the signup form.

describe('checkPasswordStrength', () => {
  it('scores weak passwords correctly', () => {
    const result = checkPasswordStrength('weak');
    expect(result.score).toBeLessThan(5);
    expect(result.isStrong).toBe(false);
  });

  it('scores strong passwords correctly', () => {
    const result = checkPasswordStrength('Str0ng!P@ssw0rd');
    expect(result.score).toBe(5);
    expect(result.isStrong).toBe(true);
  });

  it('provides feedback for missing requirements', () => {
    const result = checkPasswordStrength('weak');
    expect(result.feedback.length).toBeGreaterThan(0);
    expect(result.feedback).toContain('Password must be at least 8 characters long');
  });

  it('validates minimum length requirement', () => {
    const result = checkPasswordStrength('Short1!');
    expect(result.feedback.some((f) => f.includes('8 characters'))).toBe(true);
  });

  it('validates uppercase requirement', () => {
    const result = checkPasswordStrength('lowercase123!');
    expect(result.feedback.some((f) => f.includes('uppercase'))).toBe(true);
  });

  it('validates lowercase requirement', () => {
    const result = checkPasswordStrength('UPPERCASE123!');
    expect(result.feedback.some((f) => f.includes('lowercase'))).toBe(true);
  });

  it('validates number requirement', () => {
    const result = checkPasswordStrength('NoNumbers!');
    expect(result.feedback.some((f) => f.includes('number'))).toBe(true);
  });

  it('validates special character requirement', () => {
    const result = checkPasswordStrength('NoSpecialChars123');
    expect(result.feedback.some((f) => f.includes('special character'))).toBe(true);
  });

  it('never reports Strong for a password the gate rejects (maxLength)', () => {
    const overlong = 'Aa1!' + 'x'.repeat(200);
    const result = checkPasswordStrength(overlong);
    expect(result.score).toBe(5);
    expect(result.isStrong).toBe(false);
    expect(result.feedback.some((f) => f.includes('128 characters'))).toBe(true);
  });

  describe('ADR-0001 policy alignment', () => {
    it('requires a special character to be strong', () => {
      expect(checkPasswordStrength('Str0ngPass').isStrong).toBe(false);
      expect(checkPasswordStrength('Str0ngP@ss').isStrong).toBe(true);
    });

    it('flags missing special character in feedback', () => {
      const result = checkPasswordStrength('NoSpecialChars123');
      expect(result.feedback.some((f) => f.includes('special character'))).toBe(true);
    });
  });
});
