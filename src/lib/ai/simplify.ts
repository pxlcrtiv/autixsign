// Vernacular / plain-language simplifier — offline, deterministic.
//
// Heuristically rewrites legalese into plainer language by expanding common
// abbreviations and swapping known legalese phrases for everyday words. This
// is a seed for later vernacular (Pidgin / Yoruba) summaries (research 03).
// Pure phrase map + light sentence smoothing. No LLM.

// Ordered longest-first so multi-word phrases win over shorter overlaps.
const PHRASE_MAP: Array<[RegExp, string]> = [
  [/\bin accordance with\b/gi, 'under'],
  [/\bpursuant to\b/gi, 'under'],
  [/\bsubject to\b/gi, 'under'],
  [/\bhereinafter\b/gi, 'from now on'],
  [/\bhereby\b/gi, 'by this'],
  [/\bherein\b/gi, 'in this'],
  [/\bhereof\b/gi, 'of this'],
  [/\bhereto\b/gi, 'to this'],
  [/\baforementioned\b/gi, 'above-mentioned'],
  [/\bforthwith\b/gi, 'right away'],
  [/\bnotwithstanding\b/gi, 'despite'],
  [/\bwhereas\b/gi, 'since'],
  [/\binter alia\b/gi, 'among other things'],
  [/\bmutatis mutandis\b/gi, 'with the necessary changes'],
  [/\bwithout prejudice\b/gi, 'without affecting rights'],
  [/\bnull and void\b/gi, 'invalid'],
  [/\bin perpetuity\b/gi, 'forever'],
  [/\bforce majeure\b/gi, 'unavoidable event'],
  // Single-word swaps — applied last so phrases above are already handled.
  [/\bshall\b/gi, 'must'],
  [/\bindemnify\b/gi, 'protect'],
  [/\bindemnification\b/gi, 'protection'],
  [/\bcovenant\b/gi, 'promise'],
  [/\bterminate\b/gi, 'end'],
];

// Abbreviation expansions (kept as standalone-token swaps).
const ABBREV: Array<[RegExp, string]> = [
  [/\be\.g\.\s*/gi, 'for example '],
  [/\bi\.e\.\s*/gi, 'that is '],
  [/\betc\.\s*/gi, 'and so on '],
  [/\bvs\.\s*/gi, 'against '],
];

function applyMap(text: string, map: Array<[RegExp, string]>): string {
  let out = text;
  for (const [re, replacement] of map) {
    out = out.replace(re, replacement);
  }
  return out;
}

export function simplifyLanguage(text: string): string {
  const safe = typeof text === 'string' ? text : '';
  if (safe.trim().length === 0) return '';

  let out = applyMap(safe, PHRASE_MAP);
  out = applyMap(out, ABBREV);

  // Light sentence smoothing: collapse 3+ spaces and normalize spacing after
  // punctuation without losing meaning.
  out = out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.!?,;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  return out;
}
