import { describe, it, expect, vi } from 'vitest';

describe('rateLimit module side-effects', () => {
  it('does NOT start a cleanup interval on import', async () => {
    const spy = vi.spyOn(global, 'setInterval');
    // Import for the first time in this module graph.
    await import('../rateLimit');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
