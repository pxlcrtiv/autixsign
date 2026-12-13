# T8 — Agreement intelligence core (pure logic)

- **Goal:** `src/lib/agreement.ts` extracts structured signals from contract text offline: dates (absolute + relative), parties, monetary amounts (multi-currency incl. ₦/NGN), risk clauses, and a plain-language summary. Deterministic, no LLM.
- **Context:** Seeds the "agreement as a living object" differentiation vs DocuSign. Must be testable without a backend.
- **Seam:** `analyzeAgreement(text: string, opts?)` returning `ObligationSummary`.
- **Blocking edges:** none (new module).
- **Acceptance:** unit tests for each extractor + a stress loop over adversarial/long text; `npm test:run` stays green; no new backend dependency.
- **LLM seam:** `analyzeAgreement(text, { enrich })` where `enrich?(partial)` may augment — documented, not required for v1.
