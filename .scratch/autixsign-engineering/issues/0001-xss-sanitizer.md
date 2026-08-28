# T1 — XSS-safe `sanitizeInput` without DOMPurify no-op path

- **Goal:** `sanitizeInput`/`sanitizeHtml` must strip `<script>`, inline event handlers, and dangerous tags in jsdom AND Node (Edge Functions), using a deterministic allow-list.
- **Context:** `validation.ts` uses DOMPurify which is a no-op in Node; the existing tests fail because jsdom DOMPurify keeps `<b>` then the blind `/[<>]/g` mangles it to `bJohn/b`. Real XSS gap server-side.
- **Seam:** `sanitizeInput(input: string): string` and `sanitizeHtml(html: string): string` in `src/lib/validation.ts`.
- **Blocking edges:** none (do first).
- **Acceptance:** existing 2 failing tests pass; new tests prove `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, and `javascript:` URLs are neutralized in both environments.
- **Test file:** `src/lib/__tests__/validation.test.ts` (extend) + new `src/lib/__tests__/sanitize.node.test.ts` run with `--environment node`.
