import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// ADR-0002: anonymous/token flows reach signature_recipients only through
// the validated RPCs (get_signing_context / decline_signing). A direct
// .from("signature_recipients") query anywhere in the frontend would put the
// token table back behind client-side filtering — which is exactly how the
// forge-a-signature hole worked. This scan fails if one reappears.
// (Nested embeds like `signature_requests(... signature_recipients ...)`
// run under the parent table's RLS and are fine — this scans for direct
// table reads only.)

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(p) && !p.includes('__tests__')) out.push(p);
  }
  return out;
}

describe('ADR-0002: no direct signature_recipients access', () => {
  it('keeps the recipient table unreachable by direct query in the frontend', () => {
    const offenders = walk('src')
      .filter((f) => {
        const src = readFileSync(f, 'utf8');
        return (
          src.includes('.from("signature_recipients")') ||
          src.includes(".from('signature_recipients')")
        );
      })
      .map((f) => f.replace(/^src\//, ''));

    expect(offenders).toEqual([]);
  });
});
