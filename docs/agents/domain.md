# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`CONTEXT.md`** at the repo root: domain language, project overview, tech stack, layout, known gaps, and where work is tracked. Read it before editing `src/lib/*`.
- **`docs/adr/`**: decisions that are hard to reverse live here as numbered records (`0001-*.md`). Read the ADRs that touch the area you're about to work in.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

This is a single-context repo:

```
/
├── CONTEXT.md
├── docs/adr/
│   ├── 0001-password-policy.md
│   └── 0002-example-decision.md
└── src/
```

## Use the project's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the terms `CONTEXT.md` defines (Envelope, Recipient, Signature Request, Audit trail, …). Don't drift to synonyms it avoids.

If the concept you need isn't covered yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## New decisions

New irreversible decisions → add a numbered ADR under `docs/adr/`, then summarize it in `CONTEXT.md`.

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0001 (password policy), but worth reopening because…_
