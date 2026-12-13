import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { corsHeaders, corsHeadersWithMethods } from './cors.ts';

// Ticket #18: the shared CORS module must exist, carry the headers every
// function needs, and every relative import across the edge functions must
// resolve — five functions imported ../_shared/cors.ts for months while the
// file did not exist, and nothing in lint/type-check/build catches it
// because edge functions are outside the tsc program.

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

describe('edge function imports', () => {
  it('every relative import specifier resolves to a real file', () => {
    const dangling: string[] = [];
    for (const file of tsFiles(FUNCTIONS_DIR)) {
      const src = readFileSync(file, 'utf8');
      const re = /from\s+["'](\.[^"']+)["']/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        const target = resolve(dirname(file), m[1]);
        if (!existsSync(target)) {
          dangling.push(`${file.replace(FUNCTIONS_DIR + '/', '')} -> ${m[1]}`);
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
});
