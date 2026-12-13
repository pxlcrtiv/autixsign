// Obligation extraction — offline, deterministic.
// Extracts party/action/deadline triples from contract text. Seeds the
// "living agreement" obligation tracker (docs/research/02_ai_innovation.md).

export interface Obligation {
  party?: string;
  action: string;
  deadline?: string;
}

const DATE_HINT_RE =
  /\b(by|before|within|on|after|every|each)\s+([^.;]*?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)|next\s+\w+|each\s+(?:month|week|year|quarter)|\d+\s+(?:days?|weeks?|months?|years?)))/i;

// Party candidate: a capitalized name followed by (Role) or preceding a verb.
const PARTY_RE = /([A-Z][A-Za-z.&'-]+(?:\s+[A-Z][A-Za-z.&'-]+){0,3})\s*\(([^)]+)\)/;

const OBLIGATION_VERB_RE =
  /\b([A-Z][^.;]*?(?:shall|agrees to|must|will|is required to|agree to)\s+[^.;]+)/gi;

// Nearest preceding named entity: the LAST (Name) (Role) match in the text,
// so an obligation picks up the closest party rather than the document's first.
function findParty(beforeText: string): string | undefined {
  const re = new RegExp(PARTY_RE.source, 'g');
  let m: RegExpExecArray | null;
  let last: RegExpExecArray | null = null;
  while ((m = re.exec(beforeText)) !== null) last = m;
  return last ? `${(last[1] ?? '').trim()} (${(last[2] ?? '').trim()})` : undefined;
}

const OB_VERB_HEAD_RE = /\b(shall|agrees to|must|will|is required to|agree to)\b/i;

function findDeadline(clause: string): string | undefined {
  const m = DATE_HINT_RE.exec(clause);
  return m ? (m[2] ?? '').trim() : undefined;
}

export function extractObligations(text: string): Obligation[] {
  const safe = typeof text === 'string' ? text : '';
  if (!safe.trim()) return [];

  const out: Obligation[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(OBLIGATION_VERB_RE.source, 'gi');

  while ((m = re.exec(safe)) !== null) {
    const clause = (m[1] ?? '').trim();
    if (clause.length < 5) continue;
    // Party stated inside the clause (before its verb) wins; otherwise fall
    // back to the nearest named entity preceding the obligation.
    const verbIdx = clause.search(OB_VERB_HEAD_RE);
    const inClause = verbIdx >= 0 ? clause.slice(0, verbIdx) : clause;
    const party = findParty(inClause) ?? findParty(safe.slice(0, m.index));
    const deadline = findDeadline(clause);
    out.push({ party, action: clause, deadline });
  }

  return out;
}
