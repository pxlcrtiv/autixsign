import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  corsHeaders,
  corsHeadersWithMethods,
  securityHeaders,
} from './cors.ts';

// Ticket #18: the shared CORS module must exist, carry the headers every
// function needs, and every relative module specifier across the edge
// functions must resolve — five functions imported ../_shared/cors.ts for
// months while the file did not exist, and nothing in lint/type-check/build
// catches it because edge functions are outside the tsc program.

const FUNCTIONS_DIR = dirname(dirname(fileURLToPath(import.meta.url)));

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...tsFiles(p));
    else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) out.push(p);
  }
  return out;
}

// Catches static imports, `export … from`, side-effect imports
// (`import "./x.ts"`), and dynamic `import("./x.ts")`.
const RELATIVE_SPECIFIER_RE =
  /(?:from\s+|import\s*\(\s*|import\s+|export\s[\s\S]*?from\s+)(["'])(\.[^"']+)\1/g;

describe('edge function imports', () => {
  it('every relative module specifier resolves to a real file', () => {
    const dangling: string[] = [];
    for (const file of tsFiles(FUNCTIONS_DIR)) {
      const src = readFileSync(file, 'utf8');
      let m: RegExpExecArray | null;
      const re = new RegExp(RELATIVE_SPECIFIER_RE.source, 'g');
      while ((m = re.exec(src)) !== null) {
        const target = resolve(dirname(file), m[2]);
        if (!existsSync(target)) {
          dangling.push(`${file.replace(FUNCTIONS_DIR + '/', '')} -> ${m[2]}`);
        }
      }
    }
    expect(dangling).toEqual([]);
  });
});

describe('shared CORS module', () => {
  it('carries the Supabase CORS headers every function relies on', () => {
    expect(corsHeaders['Access-Control-Allow-Origin']).toBe('*');
    expect(corsHeaders['Access-Control-Allow-Headers']).toBe(
      'authorization, x-client-info, apikey, content-type'
    );
  });

  it('extends the base headers with Allow-Methods for preflight handlers', () => {
    expect(corsHeadersWithMethods['Access-Control-Allow-Origin']).toBe(
      corsHeaders['Access-Control-Allow-Origin']
    );
    expect(corsHeadersWithMethods['Access-Control-Allow-Methods']).toBe(
      'GET, POST, OPTIONS'
    );
  });

  it('bundles the response-hardening headers certificate responses need', () => {
    expect(securityHeaders['X-Content-Type-Options']).toBe('nosniff');
    expect(securityHeaders['X-Frame-Options']).toBe('DENY');
    expect(securityHeaders['Strict-Transport-Security']).toContain('max-age=');
  });

  // Issue #18 acceptance: a real preflight Response built the way every
  // function builds one carries the right headers on the wire.
  it('a preflight Response built from the shared headers carries them', () => {
    const res = new Response(null, { status: 204, headers: corsHeadersWithMethods });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS');
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('apikey');
  });

  // Actual (non-preflight) responses: CORS pair + security hardening.
  it('an actual Response carries CORS and security headers', () => {
    const res = new Response('{}', {
      status: 200,
      headers: { ...corsHeaders, ...securityHeaders, 'Content-Type': 'application/json' },
    });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Content-Security-Policy')).toBe("default-src 'self'");
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Type')).toBe('application/json');
  });
});
