# T14 — Vernacular / plain-language simplifier (pure logic, TDD)

- **Goal:** Heuristically rewrite legalese into plainer language (expand abbreviations, swap known legalese phrases). Seed for vernacular (Pidgin/Yoruba) summaries later (research 03).
- **Seam:** `simplifyLanguage(text: string): string` in `src/lib/ai/simplify.ts`.
- **Approach:** Deterministic phrase map (e.g. "shall"→"must", "hereinafter"→"from now on", "pursuant to"→"under", expand "e.g." etc.) + light sentence smoothing. No LLM.
- **Acceptance:** Known legalese phrases are replaced; output deterministic; output length not wildly larger; empty → ''. Stress 300 samples no throw.
- **Tests:** `src/lib/ai/simplify.test.ts`.
