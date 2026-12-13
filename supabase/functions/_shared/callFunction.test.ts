import { describe, it, expect, vi, afterEach } from 'vitest';
import { callEdgeFunction } from './callFunction.ts';

// Issue #46: the FUNCTION_SECRET fetch was copy-pasted five times; this
// pins the helper's contract (URL, method, auth header, body, parsing).

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllGlobals();
});

describe('callEdgeFunction', () => {
  it('POSTs JSON to the sibling function with the FUNCTION_SECRET bearer', async () => {
    process.env.SUPABASE_URL = 'https://sb.test';
    process.env.FUNCTION_SECRET = 'sekret';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await callEdgeFunction('legal-timestamp/generate', { signatureId: 's1' });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://sb.test/functions/v1/legal-timestamp/generate',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          Authorization: 'Bearer sekret',
        }),
        body: JSON.stringify({ signatureId: 's1' }),
      })
    );
    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.json<{ ok: boolean }>()).toEqual({ ok: true });
  });

  it('returns ok:false and the raw text on non-2xx, json() yields null on bad bodies', async () => {
    process.env.SUPABASE_URL = 'https://sb.test';
    process.env.FUNCTION_SECRET = 'sekret';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 500 })));

    const result = await callEdgeFunction('process-pdf', {});
    expect(result.ok).toBe(false);
    expect(result.status).toBe(500);
    expect(result.text).toBe('boom');
    expect(result.json()).toBeNull();
  });
});
