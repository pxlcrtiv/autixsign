# AGENTS.md — AutoSign

Engineering context for AI agents working on AutoSign (e-signature platform: React + TypeScript + Vite + Supabase + Edge Functions + Paystack).

## Agent skills

### Issue tracker

Issues live as files under `.scratch/autixsign-engineering/issues/` in this repo (solo project, no GitHub Issues written back — founder-driven). See `docs/agents/issue-tracker.md`.

### Triage labels

Not installed (no `triage` skill) — omitted.

### Domain docs

Single-context. `CONTEXT.md` at repo root + `docs/adr/` for decisions. See `docs/agents/domain.md`.

## How to work here

- Pure-logic modules (`src/lib/*`) are the testable core. UI lives in `src/components`, `src/pages`.
- Tests: `vitest` (`npm test:run`). Config: `vitest.config.ts` (jsdom, `@` alias).
- Always TDD: red → green → refactor. Tests live beside source in `__tests__/` or as `*.test.ts`.
- One ticket per branch; clear context between tickets.
- Never commit secret keys. `.env` is gitignored; `.env.example` is the template.
