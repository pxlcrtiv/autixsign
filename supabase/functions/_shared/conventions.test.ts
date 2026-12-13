import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Ticket #19 conventions (ADR-0003). Two bug classes slipped past a parse
// check during review — a leftover `export default app;` and a call site
// without its import (esbuild parses undefined identifiers happily). These
// greps pin the conventions statically.

const FUNCTIONS_DIR = dirname(dirname(fileURLToPath(import.meta.url)));

function indexFiles(): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(FUNCTIONS_DIR)) {
    const p = join(FUNCTIONS_DIR, entry);
    if (statSync(p).isDirectory()) {
      const idx = join(p, 'index.ts');
      if (existsSync(idx)) out.push(idx);
    }
  }
  return out;
}

describe('ADR-0003: framework conventions', () => {
  it('no function references Hono or a leftover `app` object', () => {
    const offenders: string[] = [];
    for (const file of indexFiles()) {
      const src = readFileSync(file, 'utf8');
      if (/from\s+["']hono/.test(src)) offenders.push(`${file}: hono import`);
      if (/\bnew Hono\b/.test(src)) offenders.push(`${file}: new Hono()`);
      if (/\bapp\.(post|get|use|all)\(/.test(src)) offenders.push(`${file}: app route`);
      if (/export default app\b/.test(src)) offenders.push(`${file}: export default app`);
    }
    expect(offenders).toEqual([]);
  });

  it('no function reads process.env (Deno.env is the convention)', () => {
    const offenders = indexFiles().filter((f) =>
      readFileSync(f, 'utf8').includes('process.env.')
    );
    expect(offenders).toEqual([]);
  });
});

describe('ADR-0003: shared auth preamble', () => {
  it('every file using the shared auth helpers imports them', () => {
    const offenders: string[] = [];
    for (const file of indexFiles()) {
      const src = readFileSync(file, 'utf8');
      for (const fn of ['authenticateCaller', 'resolveUserByToken']) {
        const uses = new RegExp(`\\b${fn}\\s*\\(`).test(src);
        const imported = new RegExp(
          `import\\s*\\{[^}]*\\b${fn}\\b[^}]*\\}\\s*from\\s*["'][^"']*\\_shared/auth\\.ts["']`
        ).test(src);
        if (uses && !imported) offenders.push(`${file}: ${fn} used without import`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no private getUserFromAuth-style helper survives', () => {
    const offenders = indexFiles().filter((f) =>
      /const getUserFromAuth|function getUserFromAuth/.test(readFileSync(f, 'utf8'))
    );
    expect(offenders).toEqual([]);
  });
});

describe('vitest aliases for edge-runtime remote specifiers', () => {
  // Deno resolves `npm:` and esm.sh URLs at the edge; vitest runs the same
  // modules through node, which cannot — so every such specifier needs an
  // alias back into node_modules. Without this pin, bumping a specifier and
  // forgetting the alias breaks the unit suite silently (or worse, tests a
  // different version than ships).
  const SPECIFIER = /from\s+["'](npm:[^"']+|https:\/\/esm\.sh\/[^"']+)["']/g;

  function collectSpecifiers(): string[] {
    const files = [
      ...indexFiles(),
      ...readdirSync(FUNCTIONS_DIR)
        .filter((entry) => statSync(join(FUNCTIONS_DIR, entry)).isDirectory())
        .flatMap((dir) =>
          readdirSync(join(FUNCTIONS_DIR, dir))
            .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
            .map((f) => join(FUNCTIONS_DIR, dir, f))
        ),
    ];
    const found = new Set<string>();
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      for (const match of content.matchAll(SPECIFIER)) found.add(match[1]);
    }
    return [...found];
  }

  it('has a vitest alias for every npm:/esm.sh specifier the functions import', () => {
    const config = readFileSync(
      join(dirname(dirname(fileURLToPath(import.meta.url))), '..', '..', 'vitest.config.ts'),
      'utf8'
    );
    const missing = collectSpecifiers().filter((spec) => !config.includes(spec));
    expect(missing).toEqual([]);
  });

  it('actually finds the specifiers (guard against a dead regex)', () => {
    const specs = collectSpecifiers();
    expect(specs.length).toBeGreaterThanOrEqual(3);
    expect(specs.some((s) => s.startsWith('npm:'))).toBe(true);
    expect(specs.some((s) => s.startsWith('https://esm.sh/'))).toBe(true);
  });
});
