import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Issue #46 item 4 (spec review): both new entry points gate on
// `documents.status === 'completed'`, but nothing in the repo used to
// write that status — the buttons could never render, and the Dashboard's
// completed count / admin certificate badge were permanently 0. The write
// now lives in complete-signature (the only moment a document completes);
// this source-level pin keeps it from silently disappearing (same grep-pin
// approach as conventions.test.ts, which exists for exactly this bug class).

const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'index.ts'),
  'utf8'
);

describe('completion state writes', () => {
  it("flips documents.status to 'completed' alongside the request", () => {
    expect(src).toMatch(
      /\.from\(\s*["']documents["']\s*\)\s*\.update\(\s*\{\s*status:\s*["']completed["']/s
    );
  });

  it('updates the document by the loaded request document_id (not the request id)', () => {
    expect(src).toMatch(
      /\.from\(\s*["']documents["']\s*\)[\s\S]{0,200}?\.eq\(\s*["']id["']\s*,\s*signatureRequest\.document_id\s*\)/
    );
  });
});
