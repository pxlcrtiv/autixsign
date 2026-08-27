import { describe, it, expect } from 'vitest';
import { diffContracts } from './contractDiff';

const BEFORE = `1. The Tenant shall pay rent of 500000 Naira monthly.
2. The Landlord may enter the premises with notice.
3. The agreement ends on 1 January 2027.`;

const AFTER = `1. The Tenant shall pay rent of 550000 Naira monthly.
2. The Landlord may enter the premises with 24 hours notice.
3. The agreement ends on 1 January 2027.
4. Pets are not allowed on the premises.`;

describe('diffContracts (redline)', () => {
  it('detects added clauses', () => {
    const d = diffContracts(BEFORE, AFTER);
    expect(d.added.some(c => /Pets are not allowed/.test(c))).toBe(true);
  });

  it('detects removed clauses', () => {
    // Swap before/after to view deletions from the other side
    const d = diffContracts(AFTER, BEFORE);
    expect(d.removed.some(c => /Pets are not allowed/.test(c))).toBe(true);
  });

  it('detects changed clauses (same slot, different text)', () => {
    const d = diffContracts(BEFORE, AFTER);
    const changed = d.changed.find(c => /rent/.test(c.before) && /rent/.test(c.after));
    expect(changed).toBeDefined();
    expect(changed!.before).toContain('500000');
    expect(changed!.after).toContain('550000');
  });

  it('keeps unchanged clauses out of diff', () => {
    const d = diffContracts(BEFORE, AFTER);
    expect(d.added.some(c => /ends on 1 January 2027/.test(c))).toBe(false);
    expect(d.removed.some(c => /ends on 1 January 2027/.test(c))).toBe(false);
    expect(d.changed.every(c => /rent|24 hours/.test(c.before + c.after))).toBe(true);
  });

  it('returns empty diff for identical texts', () => {
    const d = diffContracts(BEFORE, BEFORE);
    expect(d.added).toEqual([]);
    expect(d.removed).toEqual([]);
    expect(d.changed).toEqual([]);
  });

  it('handles empty input safely', () => {
    const d = diffContracts('', 'x');
    expect(d.added.length).toBeGreaterThan(0);
    expect(d.removed).toEqual([]);
  });

  it('stress: 200 random pairs never throw and stay deterministic', () => {
    for (let i = 0; i < 200; i++) {
      const a = `Clause A${i}. Pay ${i} naira.\nClause B. Notice required.`;
      const b = `Clause A${i}. Pay ${i * 2} naira.\nClause C. New rule.`;
      const d1 = diffContracts(a, b);
      const d2 = diffContracts(a, b);
      expect(JSON.stringify(d1)).toBe(JSON.stringify(d2)); // deterministic
      expect(Array.isArray(d1.added)).toBe(true);
    }
  });
});
