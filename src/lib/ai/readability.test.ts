import { describe, it, expect } from 'vitest';
import { scoreReadability } from './readability';

const LEGALESE = `Notwithstanding the foregoing provisions herein contained, the party hereto shall indemnify and hold harmless the other party pursuant to the terms thereof and shall furthermore covenant that such obligations shall survive termination in perpetuity and the aforementioned liabilities shall be enforced forthwith without prior notice whatsoever.`;

const PLAIN = `The person in this agreement must pay back the other person and keep them safe under the rules in this document. These duties last after the contract ends. We will act quickly and tell the other side before we make any changes.`;

describe('scoreReadability', () => {
  it('returns score 100 and jargon 0 for empty / whitespace input', () => {
    expect(scoreReadability('')).toEqual({ score: 100, level: 'Simple', jargonCount: 0 });
    const r = scoreReadability('   ');
    expect(r.score).toBe(100);
    expect(r.jargonCount).toBe(0);
  });

  it('flags jargon in a legalese paragraph', () => {
    const r = scoreReadability(LEGALESE);
    expect(r.jargonCount).toBeGreaterThan(0);
  });

  it('rates plain language higher than legalese for the same content', () => {
    const plain = scoreReadability(PLAIN);
    const legal = scoreReadability(LEGALESE);
    expect(plain.score).toBeGreaterThan(legal.score);
    // plain rewrite should land in Simple/Moderate, legalese in Complex
    expect(legal.level).toBe('Complex');
  });

  it('clamps score into 0-100', () => {
    const worst = scoreReadability(
      'Notwithstanding herein pursuant indemnify hold harmless notwithstanding herein pursuant indemnify hold harmless.'
    );
    expect(worst.score).toBeGreaterThanOrEqual(0);
    expect(worst.score).toBeLessThanOrEqual(100);
  });

  it('is deterministic for identical input', () => {
    const a = scoreReadability(LEGALESE);
    const b = scoreReadability(LEGALESE);
    expect(a).toEqual(b);
  });

  it('stress: 300 samples never throw and stay deterministic', () => {
    for (let i = 0; i < 300; i++) {
      const text = `${PLAIN} Item number ${i} is hereby acknowledged herein.`;
      const a = scoreReadability(text);
      const b = scoreReadability(text);
      expect(a).toEqual(b);
      expect(a.score).toBeGreaterThanOrEqual(0);
      expect(a.score).toBeLessThanOrEqual(100);
      expect(typeof a.level).toBe('string');
    }
  });
});
