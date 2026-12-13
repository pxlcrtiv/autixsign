// Clause classifier — offline, deterministic.
//
// Tags a clause/sentence with a category from a fixed taxonomy so downstream
// features (smart summaries, risk routing) know what domain a clause belongs
// to. Pure keyword/phrase scoring: highest score wins, ties break to 'misc'.
// No LLM — fully testable on the build server.

export type ClauseCategory =
  | 'termination'
  | 'payment'
  | 'confidentiality'
  | 'liability'
  | 'assignment'
  | 'governing-law'
  | 'misc';

// Ordered keyword/phrase lists per category. Phrases are scored higher than
// single words to reduce false positives when multiple categories overlap.
const CATEGORY_SIGNALS: Record<Exclude<ClauseCategory, 'misc'>, string[]> = {
  termination: [
    'terminate',
    'termination',
    'cancel this agreement',
    'notice of termination',
    'right to terminate',
  ],
  payment: [
    'pay',
    'payment',
    'rent',
    'fee',
    'invoice',
    'consideration',
    'shall pay',
    'monthly instalment',
  ],
  confidentiality: [
    'confidential',
    'non-disclosure',
    'nondisclosure',
    'keep confidential',
    'trade secret',
  ],
  liability: [
    'liability',
    'liable',
    'indemnif',
    'hold harmless',
    'limit of liability',
    'limited liability',
    'limits its liability',
    'limit its liability',
    'limits liability',
    'limit liability',
    'exclusion of liability',
  ],
  assignment: [
    'assign',
    'assignment',
    'transfer this agreement',
    'may not assign',
    'subcontract',
  ],
  'governing-law': [
    'governing law',
    'governed by',
    'jurisdiction',
    'applicable law',
    'venue',
    'laws of',
  ],
};

// Words that strongly indicate a payment clause and should not be overruled
// by a weaker liability match, etc. Kept conservative.
function scoreClause(clause: string): Map<ClauseCategory, number> {
  const text = clause.toLowerCase();
  const scores = new Map<ClauseCategory, number>();
  (Object.keys(CATEGORY_SIGNALS) as Array<Exclude<ClauseCategory, 'misc'>>).forEach(
    (cat) => {
      let score = 0;
      for (const sig of CATEGORY_SIGNALS[cat]) {
        // Phrases (contain a space) carry more weight than bare stems.
        const weight = sig.includes(' ') ? 2 : 1;
        if (text.includes(sig)) score += weight;
      }
      if (score > 0) scores.set(cat, score);
    }
  );
  return scores;
}

export function classifyClause(clause: string): ClauseCategory {
  const safe = typeof clause === 'string' ? clause : '';
  if (safe.trim().length === 0) return 'misc';

  const scores = scoreClause(safe);
  if (scores.size === 0) return 'misc';

  let best: ClauseCategory = 'misc';
  let bestScore = 0;
  let tie = false;
  for (const [cat, score] of scores) {
    if (score > bestScore) {
      bestScore = score;
      best = cat;
      tie = false;
    } else if (score === bestScore) {
      tie = true;
    }
  }
  // On a tie, or when the only signal is weak, default to 'misc' to avoid
  // over-confident mislabels.
  return tie ? 'misc' : best;
}
