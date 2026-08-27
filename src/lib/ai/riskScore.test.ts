import { describe, it, expect } from 'vitest';
import { scoreRisk } from './riskScore';
import type { RiskFlag } from './agreement';

const flag = (type: RiskFlag['type'], snippet = 'x'): RiskFlag => ({ type, snippet });

describe('scoreRisk', () => {
  it('returns score 0 and no reasons for empty input', () => {
    const r = scoreRisk([]);
    expect(r.score).toBe(0);
    expect(r.reasons).toEqual([]);
  });

  it('adds risk for an indemnification flag', () => {
    const r = scoreRisk([flag('indemnification')]);
    expect(r.score).toBeGreaterThan(0);
    expect(r.reasons.length).toBe(1);
    expect(r.reasons[0]).toContain('indemnification');
  });

  it('indemnification raises the score more than a soft flag', () => {
    const soft = scoreRisk([flag('confidentiality')]);
    const severe = scoreRisk([flag('indemnification')]);
    expect(severe.score).toBeGreaterThan(soft.score);
  });

  it('clamps the total score at 100', () => {
    const many: RiskFlag[] = [
      flag('indemnification'),
      flag('liability-limit'),
      flag('penalty'),
      flag('termination'),
      flag('non-assignment'),
      flag('auto-renew'),
      flag('confidentiality'),
      flag('jurisdiction'),
    ];
    const r = scoreRisk(many);
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.reasons.length).toBe(many.length);
  });

  it('is deterministic for identical input', () => {
    const flags = [flag('penalty'), flag('jurisdiction'), flag('indemnification')];
    const a = scoreRisk(flags);
    const b = scoreRisk(flags);
    expect(a).toEqual(b);
  });

  it('stress: 300 flag-sets never throw and stay deterministic', () => {
    const types: RiskFlag['type'][] = [
      'indemnification',
      'termination',
      'non-assignment',
      'liability-limit',
      'auto-renew',
      'penalty',
      'confidentiality',
      'jurisdiction',
    ];
    for (let i = 0; i < 300; i++) {
      const flags: RiskFlag[] = [];
      for (let j = 0; j < (i % 5); j++) {
        flags.push(flag(types[(i + j) % types.length] as RiskFlag['type']));
      }
      const a = scoreRisk(flags);
      const b = scoreRisk(flags);
      expect(a).toEqual(b);
      expect(a.score).toBeGreaterThanOrEqual(0);
      expect(a.score).toBeLessThanOrEqual(100);
    }
  });
});
