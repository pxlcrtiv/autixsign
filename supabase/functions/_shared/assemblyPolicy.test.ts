import { describe, it, expect } from 'vitest';
import { resolveAssemblySource } from './assemblyPolicy.ts';

// Ticket #33: assembly reads the copy the signers saw, and never
// re-watermarks (the executed artifact must match what was signed).

describe('resolveAssemblySource', () => {
  it('prefers the per-request watermarked copy signers saw', () => {
    const result = resolveAssemblySource({
      watermarked_file_path: 'watermarked/req-1.pdf',
      file_path: 'sender/original.pdf',
    });
    expect(result.sourcePath).toBe('watermarked/req-1.pdf');
  });

  it('falls back to the shared original when no copy exists', () => {
    const result = resolveAssemblySource({
      watermarked_file_path: null,
      file_path: 'sender/original.pdf',
    });
    expect(result.sourcePath).toBe('sender/original.pdf');
  });
});
