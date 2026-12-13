import { describe, it, expect } from 'vitest';
import { classifyClause, type ClauseCategory } from './classify';

const CLAUSES: Record<Exclude<ClauseCategory, 'misc'>, string> = {
  termination:
    'Either party may terminate this Agreement with 30 days written notice.',
  payment:
    'The Tenant shall pay rent of 500,000 Naira on the first day of each month.',
  confidentiality:
    'The Receiving Party shall keep all confidential information strictly confidential.',
  liability:
    'The Company limits its liability to the total fees paid under this Agreement.',
  assignment:
    'The Contractor may not assign or transfer this Agreement without consent.',
  'governing-law':
    'This Agreement shall be governed by the laws of the Federal Republic of Nigeria.',
};

describe('classifyClause', () => {
  it('classifies termination clauses', () => {
    expect(classifyClause(CLAUSES.termination)).toBe('termination');
  });

  it('classifies payment clauses', () => {
    expect(classifyClause(CLAUSES.payment)).toBe('payment');
  });

  it('classifies confidentiality clauses', () => {
    expect(classifyClause(CLAUSES.confidentiality)).toBe('confidentiality');
  });

  it('classifies liability clauses', () => {
    expect(classifyClause(CLAUSES.liability)).toBe('liability');
  });

  it('classifies assignment clauses', () => {
    expect(classifyClause(CLAUSES.assignment)).toBe('assignment');
  });

  it('classifies governing-law clauses', () => {
    expect(classifyClause(CLAUSES['governing-law'])).toBe('governing-law');
  });

  it('returns misc for empty / whitespace input', () => {
    expect(classifyClause('')).toBe('misc');
    expect(classifyClause('   ')).toBe('misc');
  });

  it('is deterministic for identical input', () => {
    const samples = Object.values(CLAUSES);
    for (const s of samples) {
      expect(classifyClause(s)).toBe(classifyClause(s));
    }
  });

  it('stress: 300 samples never throw and stay deterministic', () => {
    const categories = Object.keys(CLAUSES) as Array<keyof typeof CLAUSES>;
    for (let i = 0; i < 300; i++) {
      const base = CLAUSES[categories[i % categories.length]!];
      const clause = `${base} Reference id ${i}.`;
      const a = classifyClause(clause);
      const b = classifyClause(clause);
      expect(a).toBe(b);
      expect(typeof a).toBe('string');
    }
  });
});
