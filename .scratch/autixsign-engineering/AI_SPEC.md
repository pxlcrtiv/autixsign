# AI Layer — Spec (Track B build)

**Author:** Hermes (autonomous lead)
**Depends on:** research in `docs/research/02_ai_innovation.md`, `03_positioning.md`
**Status:** v1 — pure-logic core (offline, no LLM keys required)

## Thesis
DocuSign owns the *signature event*. AutoSign's defensible wedge is owning the
**agreement as a living, structured, intelligent object** for the long tail of
non-lawyer signers. The seed is a module that turns flat contract text into
structured obligations, parties, dates, amounts, and risk flags — then a
plain-language summary.

## v1 scope (this pass, fully testable without a backend)
- `src/lib/agreement.ts`: heuristic extractors + `analyzeAgreement()`.
- No external LLM call; deterministic and unit-testable.
- Seam preserved: `analyzeAgreement(text, opts?)` accepts an optional `enrich`
  hook so an Edge-Function LLM can later replace/augment heuristics.

## Future (OpenCode worktree build, needs Supabase + Edge Functions)
- LLM-backed drafting (RAG over clause library via pgvector).
- Obligation graph across contracts (postgres graph queries).
- Renewal/risk early-warning sweeps (Supabase Cron).
- Vernacular (Pidgin/Yoruba) summaries.

## Tickets
- 0008-agreement-intelligence.md (this module)
- future: 0009-llm-drafting, 0010-obligation-graph, 0011-renewal-sweeps
