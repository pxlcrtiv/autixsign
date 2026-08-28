# T11 — Clause classifier (pure logic, TDD)

- **Goal:** Tag a clause/sentence with a category from a fixed taxonomy. Powers smart summaries and risk routing.
- **Seam:** `classifyClause(clause: string): ClauseCategory` in `src/lib/ai/classify.ts`.
  - `ClauseCategory = 'termination'|'payment'|'confidentiality'|'liability'|'assignment'|'governing-law'|'misc'`
- **Approach:** Keyword/phrase scoring per category; highest score wins, ties → misc. Deterministic.
- **Acceptance:** One test per category asserting the right label for a representative clause. `classifyClause('')` → 'misc'. Stress 300 samples no throw.
- **Tests:** `src/lib/ai/classify.test.ts`.
