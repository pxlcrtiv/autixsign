import { describe, it, expect } from 'vitest';
import { extractObligations } from './obligations';

const SAMPLE = `
TENANCY AGREEMENT
John Doe (Landlord) and Jane Smith (Tenant) agree as follows:
1. The Tenant shall pay rent of 500000 Naira by the 1st of each month.
2. The Landlord must provide 24 hours notice before entry.
3. The Tenant agrees to maintain the premises in good condition.
4. Either party may terminate with 60 days notice.
`;

describe('extractObligations', () => {
  it('extracts at least one obligation with an action', () => {
    const obs = extractObligations(SAMPLE);
    expect(obs.length).toBeGreaterThanOrEqual(1);
    expect(obs.every(o => typeof o.action === 'string' && o.action.length > 0)).toBe(true);
  });

  it('captures the rent payment obligation and its monthly deadline', () => {
    const obs = extractObligations(SAMPLE);
    const rent = obs.find(o => /pay|rent/i.test(o.action));
    expect(rent).toBeDefined();
    expect(rent!.action).toMatch(/pay/i);
    expect(rent!.deadline).toBeDefined();
  });

  it('captures the notice obligation', () => {
    const obs = extractObligations(SAMPLE);
    const notice = obs.find(o => /notice/i.test(o.action));
    expect(notice).toBeDefined();
  });

  it('captures the party nearest the obligation, preferring one named inside the clause (ticket 0010)', () => {
    const text = `Alice (Landlord) shall maintain the roof.
Bob (Tenant) must pay rent by 1 March 2027.`;
    const obs = extractObligations(text);
    const roof = obs.find(o => /maintain the roof/.test(o.action));
    expect(roof?.party).toBe('Alice (Landlord)');
    const rent = obs.find(o => /pay rent/.test(o.action));
    expect(rent?.party).toBe('Bob (Tenant)');
    expect(rent?.deadline).toBeDefined();
  });

  it('returns empty array for empty input', () => {
    expect(extractObligations('')).toEqual([]);
    expect(extractObligations('   ')).toEqual([]);
  });

  it('stress: 500 random samples never throw and stay deterministic', () => {
    for (let i = 0; i < 500; i++) {
      const text = `Party ${i} shall pay ${i} naira by next week. Party ${i} must report monthly.`;
      const a = JSON.stringify(extractObligations(text));
      const b = JSON.stringify(extractObligations(text));
      expect(a).toBe(b);
      expect(Array.isArray(extractObligations(text))).toBe(true);
    }
  });
});
