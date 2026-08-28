// Obligation extraction — offline, deterministic.
// Extracts party/action/deadline triples from contract text. Seeds the
// "living agreement" obligation tracker (docs/research/02_ai_innovation.md).

export interface Obligation {
  party?: string;
  action: string;
  deadline?: string;
}

const DATE_HINT_RE =
  /\b(by|before|within|on|after|every|each)\s+([^.;]+(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)|next\s+\w+|each\s+(?:month|week|year|quarter)|\d+\s+(?:days?|weeks?|months?|years?)))/i;

// Party candidate: a capitalized name followed by (Role) or preceding a verb.
const PARTY_RE = /([A-Z][A-Za-z.&'-]+(?:\s+[A-Z][A-Za-z.&'-]+){0,3})\s*\(([^)]+)\)/;

const OBLIGATION_VERB_RE =
  /\b([A-Z][^.;]*?(?:shall|agrees to|must|will|is required to|agree to)\s+[^.;]+)/gi;

function findParty(beforeText: string): string | undefined {
  const m = PARTY_RE.exec(beforeText);
  return m ? `${m[1].trim()} (${m[2].trim()})` : undefined;
}

function findDeadline(clause: string): string | undefined {
  const m = DATE_HINT_RE.exec(clause);
  return m ? m[2].trim() : undefined;
}

export function extractObligations(text: string): Obligation[] {
  const safe = typeof text === 'string' ? text : '';
  if (!safe.trim()) return [];

  const out: Obligation[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(OBLIGATION_VERB_RE.source, 'gi');

  while ((m = re.exec(safe)) !== null) {
    const clause = m[1].trim();
    if (clause.length < 5) continue;
    const party = findParty(safe.slice(0, m.index));
    const deadline = findDeadline(clause);
    out.push({ party, action: clause, deadline });
  }

  return out;
}
