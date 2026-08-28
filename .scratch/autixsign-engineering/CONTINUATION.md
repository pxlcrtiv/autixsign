# AutoSign — Autonomous Continuation State

**Policy (founder mandate 2026-08-27):** proceed without stopping. Full autonomy.
**Method:** Matt Pocock flow + TDD (RED → GREEN → commit). One branch per ticket.
**Guard rails:** server is 1 CPU / ~4.5GB / disk near full. Never push to remote.
  Run `df -h / | tail -1` first; abort if free < 1G. One heavy command at a time.
**Last completed ticket:** 0014
**Next ticket:** 0020 (BLOCKED — backend/LLM; escalate to founder)
**Status:** IN_PROGRESS (autonomous loop active via cron every 20m + live session)

## Backlog (pure-logic, TDD-verifiable, no backend/keys needed)
- 0009 contract-diff — redline detector (added/removed/changed clauses)
- 0010 obligation-extraction — party/action/deadline triples
- 0011 clause-classifier — tag clause category
- 0012 readability-score — 0-100 + jargon density
- 0013 risk-score-aggregator — combine riskFlags into score
- 0014 vernacular-summary — heuristic legalese simplifier

## Blocked (need Supabase + Edge Functions + LLM key — escalate to founder)
- 0020 llm-drafting (RAG over clause library)
- 0021 obligation-graph (pgvector / postgres graph)
- 0022 renewal-sweeps (Supabase Cron)

## Branching
Each ticket → `feat/t<NNN>-<slug>` branched off `feat/agreement-intelligence`.
Unmerged (review pending founder). Do NOT push.
