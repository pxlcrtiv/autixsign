# AGENTS.md — AutoSign

Engineering context for AI agents working on AutoSign (e-signature platform: React + TypeScript + Vite + Supabase + Edge Functions + Paystack).

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for pxlcrtiv/autixsign. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles, label strings equal to their names. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `CONTEXT.md` + `docs/adr/`. See `docs/agents/domain.md`.

## How to work here

- Pure-logic modules (`src/lib/*`) are the testable core. UI lives in `src/components`, `src/pages`.
- Tests: `vitest` (`npm run test:run`). Config: `vitest.config.ts` (jsdom, `@` alias).
- Always TDD: red → green → refactor. Tests live beside source in `__tests__/` or as `*.test.ts`.
- One ticket per branch; clear context between tickets.
- Never commit secret keys. `.env` is gitignored; `.env.example` is the template.
