# T13 — Risk score aggregator (pure logic, TDD)

- **Goal:** Turn the `riskFlags` from `agreement.ts` into a single 0-100 risk score with human-readable reasons. Powers the risk dashboard.
- **Seam:** `scoreRisk(flags: RiskFlag[]): { score: number; reasons: string[] }` in `src/lib/ai/riskScore.ts`. Import `RiskFlag` from `./agreement`.
- **Approach:** Weighted sum — severe (indemnification, liability-limit, penalty) weigh more than soft (confidentiality, jurisdiction). Clamp 0-100. `reasons` lists each flag's type + snippet.
- **Acceptance:** Empty → score 0, reasons []. Adding indemnification raises score. Deterministic. Stress 300 flag-sets no throw.
- **Tests:** `src/lib/ai/riskScore.test.ts`.
