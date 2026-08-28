# T9 — Contract diff / redline detector (pure logic, TDD)

- **Goal:** Given two contract texts (before/after), produce a structured redline: clauses added, removed, and changed (with before/after snippet). This is the seed for AI redline intelligence vs DocuSign (research 02).
- **Seam:** `diffContracts(before: string, after: string): ClauseDiff` in `src/lib/ai/contractDiff.ts`.
  - `ClauseDiff = { added: string[]; removed: string[]; changed: Array<{ before: string; after: string }> }`
- **Approach:** Split each text into clause-like units (by blank-line / numbered-item / sentence boundaries), normalize whitespace/case, then set-compare. For changed, pair removed↔added by highest token-overlap above a threshold.
- **Acceptance (RED→GREEN):**
  - Sample 3-clause doc: clause A unchanged, clause B edited, clause C added, clause D removed.
  - `added` contains C, `removed` contains D, `changed` contains {before:B, after:B'}.
  - Deterministic; stress loop over 200 random pairs doesn't throw.
- **Tests:** `src/lib/ai/contractDiff.test.ts`.
- **Build:** `npm run build` must pass.
