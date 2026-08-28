import { describe, it, expect } from 'vitest';
import { analyzeAgreement } from './agreement';

const SAMPLE = `
TENANCY AGREEMENT
This Agreement is made on 12 March 2026 between John Doe (Landlord) and Jane Smith (Tenant).
The monthly rent is ₦500,000 (five hundred thousand Naira) payable by the 1st of each month.
A deposit of $2,000 is required. The term is 12 months from 12 March 2026.
The Tenant shall not assign this Agreement without the Landlord's written consent.
Either party may terminate with 60 days notice.
The Tenant indemnifies the Landlord against all losses.
Governing law: Nigeria.
`;

describe('analyzeAgreement', () => {
  it('extracts parties', () => {
    const r = analyzeAgreement(SAMPLE);
    expect(r.parties.length).toBeGreaterThanOrEqual(2);
    const names = r.parties.join(' ');
    expect(names).toContain('John Doe');
    expect(names).toContain('Jane Smith');
  });

  it('extracts absolute dates', () => {
    const r = analyzeAgreement(SAMPLE);
    expect(r.dates).toContain('12 March 2026');
  });

  it('extracts monetary amounts in multiple currencies', () => {
    const r = analyzeAgreement(SAMPLE);
    const amounts = r.amounts.map(a => `${a.currency}${a.value}`);
    expect(amounts).toContain('NGN500000');
    expect(amounts).toContain('USD2000');
  });

  it('flags risk clauses by keyword', () => {
    const r = analyzeAgreement(SAMPLE);
    const flags = r.riskFlags.map(f => f.type);
    expect(flags).toContain('indemnification');
    expect(flags).toContain('termination');
    expect(flags).toContain('non-assignment');
  });

  it('produces a non-empty plain-language summary', () => {
    const r = analyzeAgreement(SAMPLE);
    expect(r.summary.length).toBeGreaterThan(20);
    expect(r.summary.toLowerCase()).toContain('agreement');
  });

  it('handles empty / non-string input safely', () => {
    expect(() => analyzeAgreement('')).not.toThrow();
    const r = analyzeAgreement('   ');
    expect(r.parties).toEqual([]);
    expect(r.amounts).toEqual([]);
  });

  it('supports an optional enrich hook without breaking', () => {
    const r = analyzeAgreement(SAMPLE, {
      enrich: async (partial) => ({ ...partial, enriched: true })
    });
    expect(r).toBeDefined();
  });
});
