// Contract redline / diff detector — offline, deterministic.
// Split each text into clause-like units, normalize, set-compare for
// added/removed, and pair changed units by token overlap. Seeds AI redline
// intelligence (docs/research/02_ai_innovation.md).

export interface ChangedClause {
  before: string;
  after: string;
}

export interface ClauseDiff {
  added: string[];
  removed: string[];
  changed: ChangedClause[];
}

// Split into clause units: by numbered items, blank lines, or sentence-ish
// boundaries. Keep it robust for plain contract text.
function splitClauses(text: string): string[] {
  const safe = typeof text === 'string' ? text : '';
  // First split on double-newlines / numbered prefixes.
  const blocks = safe
    .split(/\n\s*\n|(?=^\s*\d+[.)]\s)/m)
    .map(b => b.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const b of blocks) {
    // Further split very long blocks on sentence ends.
    const sentences = b.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
    if (sentences.length > 1 && b.length > 120) {
      out.push(...sentences);
    } else {
      out.push(b);
    }
  }
  return out;
}

function normalize(clause: string): string {
  return clause
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:(){}[\]"'`]/g, '')
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(normalize(a).split(' ').filter(Boolean));
  const tb = new Set(normalize(b).split(' ').filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  // Jaccard-ish
  return inter / (ta.size + tb.size - inter);
}

export function diffContracts(before: string, after: string): ClauseDiff {
  const beforeClauses = splitClauses(before);
  const afterClauses = splitClauses(after);

  const beforeNorm = beforeClauses.map(normalize);
  const afterNorm = afterClauses.map(normalize);

  const added: string[] = [];
  const removed: string[] = [];
  const changed: ChangedClause[] = [];

  // Removed = in before, not in after
  const afterSet = new Set(afterNorm);
  beforeClauses.forEach((c, i) => {
    if (!afterSet.has(beforeNorm[i] ?? '')) removed.push(c);
  });

  // Added = in after, not in before
  const beforeSet = new Set(beforeNorm);
  afterClauses.forEach((c, i) => {
    if (!beforeSet.has(afterNorm[i] ?? '')) added.push(c);
  });

  // Changed = same normalized slot missing in opposite set but high overlap
  // between a removed and an added clause. A paired clause must leave BOTH
  // lists — otherwise an edited clause is double-counted as removed + changed.
  const pairedRemoved = new Set<number>();
  removed.forEach((r, ri) => {
    let best: { after: string; score: number } | null = null;
    for (const a of added) {
      const s = tokenOverlap(r, a);
      if (s > 0.4 && (!best || s > best.score)) best = { after: a, score: s };
    }
    if (best) {
      changed.push({ before: r, after: best.after });
      const idx = added.indexOf(best.after);
      if (idx >= 0) added.splice(idx, 1);
      pairedRemoved.add(ri);
    }
  });

  return { added, removed: removed.filter((_, i) => !pairedRemoved.has(i)), changed };
}
