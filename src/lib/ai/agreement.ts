// Agreement intelligence — offline, deterministic.
//
// Seeds AutoSign's "agreement as a living object" differentiation (see
// docs/research/02_ai_innovation.md). Extracts structured signals from
// contract text WITHOUT an LLM so it is fully testable on the build server.
//
// LLM seam: `analyzeAgreement(text, { enrich })` — `enrich` is an optional
// async hook (Edge Function calling an LLM) that may augment the result. v1
// ships with heuristics only; the seam lets a future build swap in AI.

export interface Amount {
  value: number;
  currency: string; // ISO-ish: NGN, USD, EUR, GBP, ...
  raw: string;
}

export interface DateRef {
  raw: string;
  iso?: string; // best-effort ISO when parseable
}

export type RiskType =
  | 'indemnification'
  | 'termination'
  | 'non-assignment'
  | 'liability-limit'
  | 'auto-renew'
  | 'penalty'
  | 'confidentiality'
  | 'jurisdiction';

export interface RiskFlag {
  type: RiskType;
  snippet: string;
}

export interface ObligationSummary {
  parties: string[];
  dates: string[];
  amounts: Amount[];
  riskFlags: RiskFlag[];
  summary: string;
  enriched?: boolean;
}

export interface AnalyzeOptions {
  // Sync seam: merge heuristic output with hook additions. Async LLM
  // enrichment goes through analyzeAgreementAsync.
  enrich?: (partial: ObligationSummary) => Partial<ObligationSummary>;
}

// --- currency symbols / codes -> ISO
const CURRENCY_MAP: Record<string, string> = {
  '₦': 'NGN', '₦ ': 'NGN', 'naira': 'NGN', 'ngn': 'NGN',
  '$': 'USD', 'usd': 'USD', 'dollars': 'USD',
  '€': 'EUR', 'eur': 'EUR', 'euro': 'EUR',
  '£': 'GBP', 'gbp': 'GBP', 'pounds': 'GBP',
};

const RISK_PATTERNS: Array<{ type: RiskType; re: RegExp }> = [
  { type: 'indemnification', re: /indemnif(y|ies|ication)/i },
  { type: 'termination', re: /terminat(e|ion|ing)/i },
  { type: 'non-assignment', re: /(not|shall not|may not)\s+(assign|transfer)/i },
  { type: 'liability-limit', re: /(limit(ed|ing)?\s+of\s+liability|liability\s+is\s+limited)/i },
  { type: 'auto-renew', re: /(auto(?:matically)?\s+renew|evergreen)/i },
  { type: 'penalty', re: /penalt(y|ies)/i },
  { type: 'confidentiality', re: /confidential/i },
  { type: 'jurisdiction', re: /governing\s+law|jurisdiction/i },
];

// Heuristic party extraction: "between X (Role) and Y (Role)" or
// "X and Y entered into". Keeps it conservative to avoid false positives.
const PARTY_RE =
  /(?:between|among)\s+([A-Z][A-Za-z.&'-]+(?:\s+[A-Z][A-Za-z.&'-]+){0,3})\s*\(([^)]+)\)\s+and\s+([A-Z][A-Za-z.&'-]+(?:\s+[A-Z][A-Za-z.&'-]+){0,3})\s*\(([^)]+)\)/;

const ABSOLUTE_DATE_RE =
  /\b(\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i;

// Relative ("within 30 days", "next month") — carried as raw text because
// there is no anchor date to resolve them against.
const RELATIVE_DATE_RE =
  /\b((?:within|in)\s+\d+\s+(?:days?|weeks?|months?|years?)|(?:next|this)\s+(?:week|month|year)|(?:end of|beginning of)\s+(?:the\s+)?(?:week|month|year))\b/i;

const AMOUNT_RE =
  /(?:₦|NGN|NGN|USD|\$|\bUSD\b|\bNGN\b|€|EUR|\bEUR\b|£|GBP|\bGBP\b)\s?([\d,]+(?:\.\d{2})?)/gi;

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

function toCurrency(token: string): string {
  const t = token.trim().toLowerCase();
  if (CURRENCY_MAP[t]) return CURRENCY_MAP[t];
  // symbol prefixes
  if (t.startsWith('₦')) return 'NGN';
  if (t.startsWith('$')) return 'USD';
  if (t.startsWith('€')) return 'EUR';
  if (t.startsWith('£')) return 'GBP';
  return 'USD';
}

function extractAmounts(text: string): Amount[] {
  const out: Amount[] = [];
  const re = new RegExp(AMOUNT_RE.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const full = m[0];
    const digits = m[1];
    if (!digits) continue;
    const prefix = full.replace(/[\d,.\s]/g, '').trim() || '$';
    const value = parseFloat(digits.replace(/,/g, ''));
    if (Number.isFinite(value)) {
      out.push({ value, currency: toCurrency(prefix), raw: full.trim() });
    }
  }
  return out;
}

function extractDates(text: string): DateRef[] {
  const out: DateRef[] = [];
  const re = new RegExp(ABSOLUTE_DATE_RE.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[1];
    if (!raw) continue;
    const parts = raw.split(/\s+/);
    const day = parseInt(parts[0] ?? '', 10);
    const month = MONTHS[(parts[1] ?? '').toLowerCase()];
    const year = parseInt(parts[2] ?? '', 10);
    let iso: string | undefined;
    if (month) {
      const d = new Date(Date.UTC(year, month - 1, day));
      if (d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
        iso = d.toISOString().slice(0, 10);
      }
    }
    out.push({ raw, iso });
  }
  const rre = new RegExp(RELATIVE_DATE_RE.source, 'gi');
  let rm: RegExpExecArray | null;
  while ((rm = rre.exec(text)) !== null) {
    const raw = rm[1];
    if (raw) out.push({ raw });
  }
  return out;
}

function extractParties(text: string): string[] {
  const out: string[] = [];
  const m = PARTY_RE.exec(text);
  if (m) {
    out.push(`${(m[1] ?? '').trim()} (${(m[2] ?? '').trim()})`);
    out.push(`${(m[3] ?? '').trim()} (${(m[4] ?? '').trim()})`);
  }
  return out;
}

function extractRiskFlags(text: string): RiskFlag[] {
  const flags: RiskFlag[] = [];
  for (const { type, re } of RISK_PATTERNS) {
    const m = re.exec(text);
    if (m && m.index != null) {
      const start = Math.max(0, m.index - 20);
      const end = Math.min(text.length, m.index + m[0].length + 20);
      flags.push({ type, snippet: text.slice(start, end).replace(/\s+/g, ' ').trim() });
    }
  }
  return flags;
}

function buildSummary(s: Omit<ObligationSummary, 'summary'>): string {
  const parts: string[] = [];
  parts.push(`This agreement involves ${s.parties.length} identified party/parties.`);
  if (s.amounts.length) {
    const amts = s.amounts.map(a => `${a.currency} ${a.value.toLocaleString()}`).join(', ');
    parts.push(`Financial amounts: ${amts}.`);
  }
  if (s.dates.length) parts.push(`Key dates referenced: ${s.dates.join(', ')}.`);
  if (s.riskFlags.length) {
    parts.push(`Review recommended for: ${s.riskFlags.map(f => f.type).join(', ')}.`);
  }
  return parts.join(' ');
}

export function analyzeAgreement(
  text: string,
  opts?: AnalyzeOptions
): ObligationSummary {
  const safe = typeof text === 'string' ? text : '';
  const base: ObligationSummary = {
    parties: extractParties(safe),
    dates: extractDates(safe).map(d => d.raw),
    amounts: extractAmounts(safe),
    riskFlags: extractRiskFlags(safe),
    summary: '',
  };
  base.summary = buildSummary(base);

  // Live enrich seam: a sync hook merges its additions over the heuristic
  // base. (Awaiting an LLM is the caller's option — analyzeAgreementAsync
  // below handles async enrichment.)
  if (opts?.enrich) {
    return { ...base, ...opts.enrich(base), enriched: true };
  }
  return base;
}

export async function analyzeAgreementAsync(
  text: string,
  opts: { enrich: (partial: ObligationSummary) => Promise<Partial<ObligationSummary>> }
): Promise<ObligationSummary> {
  const base = analyzeAgreement(text);
  const extra = await opts.enrich(base);
  return { ...base, ...extra, enriched: true };
}
