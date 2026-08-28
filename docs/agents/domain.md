# Domain Docs (single-context)

- `CONTEXT.md` (repo root) is the source of truth for domain language and known weak spots.
- Decisions that are hard to reverse live in `docs/adr/` as numbered records (`0001-*.md`).
- Consumers: agents must read `CONTEXT.md` before editing `src/lib/*` and check `docs/adr/` for the area they touch.
- New irreversible decisions → add an ADR, then summarize it in `CONTEXT.md`.
