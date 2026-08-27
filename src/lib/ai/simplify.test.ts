import { describe, it, expect } from 'vitest';
import { simplifyLanguage } from './simplify';

describe('simplifyLanguage', () => {
  it('returns empty string for empty / whitespace input', () => {
    expect(simplifyLanguage('')).toBe('');
    expect(simplifyLanguage('   ')).toBe('');
  });

  it('replaces "shall" with "must"', () => {
    expect(simplifyLanguage('The tenant shall pay rent.')).toContain('must');
    expect(simplifyLanguage('The tenant shall pay rent.')).not.toMatch(/\bshall\b/i);
  });

  it('expands "hereinafter" to "from now on"', () => {
    const out = simplifyLanguage('The Company hereinafter referred to as the Provider.');
    expect(out.toLowerCase()).toContain('from now on');
  });

  it('expands "pursuant to" to "under"', () => {
    const out = simplifyLanguage('Pursuant to the terms, the party must comply.');
    expect(out.toLowerCase()).toContain('under');
    expect(out.toLowerCase()).not.toContain('pursuant');
  });

  it('does not blow the output length up wildly', () => {
    const input = 'Notwithstanding the foregoing, the party herein shall indemnify the other party.';
    const out = simplifyLanguage(input);
    expect(out.length).toBeLessThanOrEqual(input.length * 3);
  });

  it('is deterministic for identical input', () => {
    const input = 'Hereinafter the landlord shall, pursuant to this deed, indemnify the tenant.';
    expect(simplifyLanguage(input)).toBe(simplifyLanguage(input));
  });

  it('stress: 300 samples never throw and stay deterministic', () => {
    const phrases = [
      'The party shall pay.',
      'Hereinafter known as X.',
      'Pursuant to the agreement.',
      'In accordance with the law, the tenant must leave.',
      'The aforementioned person is liable.',
    ];
    for (let i = 0; i < 300; i++) {
      const text = `${phrases[i % phrases.length]} Ref ${i}.`;
      const a = simplifyLanguage(text);
      const b = simplifyLanguage(text);
      expect(a).toBe(b);
      expect(typeof a).toBe('string');
    }
  });
});
