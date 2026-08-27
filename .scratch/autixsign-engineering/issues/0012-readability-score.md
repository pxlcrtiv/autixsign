# T12 — Readability scorer (pure logic, TDD)

- **Goal:** Score contract readability 0-100 (higher = plainer). Helps the "plain-language explainer" AI feature (research 02).
- **Seam:** `scoreReadability(text: string): { score: number; level: string; jargonCount: number }` in `src/lib/ai/readability.ts`.
- **Approach:** Heuristic — sentence length, word syllables (vowel-group estimate), and jargon density (count of legalese terms list). Combine into 0-100 with a level label (Simple/Moderate/Complex).
- **Acceptance:** A long legalese paragraph scores lower than a plain rewrite of the same content. Deterministic. Empty → score 100, jargon 0. Stress 300 samples no throw.
- **Tests:** `src/lib/ai/readability.test.ts`.
