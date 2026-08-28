// Risk score aggregator — offline, deterministic.
//
// Turns the `riskFlags` extracted by `agreement.ts` into a single 0-100 risk
// score with human-readable reasons, powering the risk dashboard. Severe
// clauses (indemnification, liability-limit, penalty) weigh more than soft
// ones (confidentiality, jurisdiction). Pure heuristics, no LLM.

import type { RiskFlag, RiskType } from './agreement';

export interface RiskScoreResult {
  score: number; // 0-100, higher = riskier
  reasons: string[]; // one entry per flag: "<type>: <snippet>"
}

// Per-flag contribution to the unclamped risk total.
const SEVERE: RiskType[] = ['indemnification', 'liability-limit', 'penalty'];
const WEIGHTS: Record<RiskType, number> = {
  indemnification: 30,
  'liability-limit': 25,
  penalty: 20,
  termination: 12,
  'non-assignment': 10,
  'auto-renew': 10,
  confidentiality: 6,
  jurisdiction: 6,
};

function clamp(n: number, min: number, max: number): number {
  return n < min ? min : n > max ? max : n;
}

export function scoreRisk(flags: RiskFlag[]): RiskScoreResult {
  const safe = Array.isArray(flags) ? flags : [];
  if (safe.length === 0) return { score: 0, reasons: [] };

  let total = 0;
  const reasons: string[] = [];
  for (const f of safe) {
    const type = (f?.type ?? 'jurisdiction') as RiskType;
    const weight = WEIGHTS[type] ?? 6;
    total += weight;
    const snippet = typeof f?.snippet === 'string' ? f.snippet : '';
    reasons.push(`${type}: ${snippet}`.trim());
  }

  // Diminishing returns when many flags stack, so two contracts with a few
  // severe flags aren't dwarfed by one with dozens of soft flags. Still
  // monotonic: adding any flag never lowers the score.
  const score = Math.round(clamp(Math.sqrt(total) * 12, 0, 100));

  return { score, reasons };
}

// Re-export so callers can treat severe vs soft set consistently.
export { SEVERE };
