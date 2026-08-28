// Contract readability scorer — offline, deterministic.
//
// Scores how plain a contract is from 0 (dense legalese) to 100 (plain
// language). Higher = easier to read. Feeds the "plain-language explainer"
// AI feature (docs/research/02_ai_innovation.md). Pure heuristics: sentence
// length, syllable-per-word estimate, and a jargon density count. No LLM.

export interface ReadabilityResult {
  score: number; // 0-100, higher = plainer
  level: 'Simple' | 'Moderate' | 'Complex';
  jargonCount: number;
}

// Legalese / dense-boilerplate terms. Case-insensitive whole-word match.
const JARGON_TERMS: string[] = [
  'notwithstanding',
  'herein',
  'hereby',
  'hereto',
  'hereof',
  'therein',
  'thereof',
  'thereto',
  'whereas',
  'pursuant',
  'aforementioned',
  'forthwith',
  'indemnify',
  'indemnification',
  'hold harmless',
  'covenant',
  'shall',
  'hereinafter',
  'therewith',
  'party hereto',
  'mutatis mutandis',
  'inter alia',
  'force majeure',
  'in perpetuity',
  'null and void',
  'without prejudice',
];

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length === 0) return 0;
  if (w.length <= 3) return 1;
  // Count vowel groups, minus trailing 'e'.
  const groups = w.match(/[aeiouy]+/g);
  let count = groups ? groups.length : 1;
  if (w.endsWith('e') && count > 1) count -= 1;
  return Math.max(1, count);
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitWords(text: string): string[] {
  return text
    .replace(/[^A-Za-z'\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
}

function countJargon(text: string): number {
  const lower = text.toLowerCase();
  let count = 0;
  for (const term of JARGON_TERMS) {
    // Whole-term match (phrase or word).
    let idx = lower.indexOf(term);
    while (idx !== -1) {
      count++;
      idx = lower.indexOf(term, idx + term.length);
    }
  }
  return count;
}

export function scoreReadability(text: string): ReadabilityResult {
  const safe = typeof text === 'string' ? text : '';
  if (safe.trim().length === 0) {
    return { score: 100, level: 'Simple', jargonCount: 0 };
  }

  const sentences = splitSentences(safe);
  const words = splitWords(safe);
  const wordCount = words.length;

  const jargonCount = countJargon(safe);

  if (wordCount === 0) {
    return { score: 100, level: 'Simple', jargonCount: 0 };
  }

  // Average words per sentence.
  const avgWordsPerSentence = wordCount / Math.max(1, sentences.length);

  // Average syllables per word.
  let totalSyllables = 0;
  for (const w of words) totalSyllables += countSyllables(w);
  const avgSyllablesPerWord = totalSyllables / wordCount;

  // Jargon ratio (capped at 1).
  const jargonRatio = Math.min(1, jargonCount / wordCount);

  // Penalties (each 0..1, combined then scaled to 0..100).
  const lengthPenalty = clamp01((avgWordsPerSentence - 15) / 25); // 15 words fine, 40 = max
  const syllablePenalty = clamp01((avgSyllablesPerWord - 1.4) / 0.8); // 1.4 fine, 2.2 = max
  const jargonPenalty = jargonRatio;

  const combinedPenalty =
    0.45 * lengthPenalty + 0.2 * syllablePenalty + 0.35 * jargonPenalty;

  const score = Math.round(clamp(0, 100, 100 * (1 - combinedPenalty)));

  let level: ReadabilityResult['level'] = 'Simple';
  if (score < 40) level = 'Complex';
  else if (score < 70) level = 'Moderate';

  return { score, level, jargonCount };
}

function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function clamp(min: number, max: number, n: number): number {
  return n < min ? min : n > max ? max : n;
}
