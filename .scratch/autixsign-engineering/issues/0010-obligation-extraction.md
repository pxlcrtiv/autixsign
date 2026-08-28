# T10 — Obligation extraction (pure logic, TDD)

- **Goal:** Extract obligations as structured triples from contract text: who must do what, and by when. Feeds the "living agreement" obligation tracker (research 02).
- **Seam:** `extractObligations(text: string): Obligation[]` in `src/lib/ai/obligations.ts`.
  - `Obligation = { party?: string; action: string; deadline?: string }`
- **Approach:** Lightweight NLP — regex for patterns like "<Party> shall|agrees to|must|will <verb phrase>[, until|by <date>]". Capture party from preceding named entity if present; capture deadline from date extractor (reuse `analyzeAgreement` date logic or a local helper).
- **Acceptance:**
  - On the tenancy sample, assert ≥1 obligation whose `action` mentions rent/pay and a `deadline` is captured.
  - Empty input → `[]`. Stress over 500 samples no throw.
- **Tests:** `src/lib/ai/obligations.test.ts`.
