import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Issue: every edge function boots through rateLimiter, which imported
// deno.land/x/upstash_redis — its dependency chain reaches denopkg.com,
// whose TLS cert does not match (poisoned/broken DNS path), so ALL 20
// functions failed to boot locally with BOOT_ERROR. Upstash's REST API is
// plain HTTP, so the SDK is replaced with fetch — which also makes this
// module testable for the first time (it was untestable behind a Deno URL
// import).

const KV_URL = 'https://kv.example.test';
const KV_TOKEN = 'test-token';

function mockEnv(overrides: Record<string, string | undefined>) {
  const store: Record<string, string | undefined> = { ...overrides };
  vi.stubGlobal('Deno', {
    env: { get: (k: string) => store[k] },
  });
}

/** Upstash REST responder: answers commands from a scripted queue. */
function mockFetch(results: unknown[]) {
  const fetchMock = vi.fn().mockImplementation(async () => {
    const result = results.length > 1 ? results.shift() : results[0];
    return {
      ok: true,
      status: 200,
      json: async () => ({ result }),
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('checkRateLimit', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('fails open without any network call when Redis is not configured', async () => {
    mockEnv({});
    const fetchMock = mockFetch([]);
    const { checkRateLimit } = await import('./rateLimiter');

    const result = await checkRateLimit('user-1', 10, 60);
    expect(result).toEqual({
      allowed: true,
      remaining: 10,
      resetTime: expect.any(Number),
      limit: 10,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('allows and records the request when under the limit', async () => {
    mockEnv({ KV_REST_API_URL: KV_URL, KV_REST_API_TOKEN: KV_TOKEN });
    // zremrangebyscore, zcard(=2), zadd, expire
    const fetchMock = mockFetch([undefined, 2, undefined, 1]);
    const { checkRateLimit } = await import('./rateLimiter');

    const result = await checkRateLimit('user-1', 10, 60);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(7); // 10 - 2 - 1
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // sliding-window discipline: prune, count, add, expire — in order
    const commands = fetchMock.mock.calls.map(
      (c: unknown[]) => (JSON.parse((c as RequestInit[])[1]?.body as string) as string[])[0]
    );
    expect(commands).toEqual([
      'zremrangebyscore',
      'zcard',
      'zadd',
      'expire',
    ]);
    // the request went to the configured URL with the token
    expect(fetchMock.mock.calls[0][0]).toBe(KV_URL);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${KV_TOKEN}`
    );
  });

  it('denies when the window is already full and does not add a new entry', async () => {
    mockEnv({ KV_REST_API_URL: KV_URL, KV_REST_API_TOKEN: KV_TOKEN });
    // zremrangebyscore, zcard(=10 → full), zrange → oldest entry [member, score]
    const fetchMock = mockFetch([undefined, 10, ['1000-0.5', 1000]]);
    const { checkRateLimit } = await import('./rateLimiter');

    const result = await checkRateLimit('user-1', 10, 60);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.resetTime).toBe(1000 * 1000);

    const commands = fetchMock.mock.calls.map(
      (c: unknown[]) => (JSON.parse((c as RequestInit[])[1]?.body as string) as string[])[0]
    );
    expect(commands).toEqual(['zremrangebyscore', 'zcard', 'zrange']);
    expect(commands).not.toContain('zadd');
  });

  it('fails open when the Upstash call errors', async () => {
    mockEnv({ KV_REST_API_URL: KV_URL, KV_REST_API_TOKEN: KV_TOKEN });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const { checkRateLimit } = await import('./rateLimiter');

    const result = await checkRateLimit('user-1', 10, 60);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(10);
  });
});

describe('validateRequestSize', () => {
  const requestWithLength = (length: string | null) =>
    ({
      headers: { get: (h: string) => (h === 'content-length' ? length : null) },
    }) as unknown as Request;

  it('rejects requests over the cap and accepts under it', async () => {
    const { validateRequestSize } = await import('./rateLimiter');
    expect(await validateRequestSize(requestWithLength('100'), 50)).toEqual({
      valid: false,
      size: 100,
    });
    expect(await validateRequestSize(requestWithLength('10'), 50)).toEqual({
      valid: true,
      size: 10,
    });
  });

  it('allows requests that declare no size', async () => {
    const { validateRequestSize } = await import('./rateLimiter');
    expect(await validateRequestSize(requestWithLength(null), 50)).toEqual({
      valid: true,
      size: 0,
    });
  });
});

describe('cache helpers (get-analytics-data)', () => {
  it('setCachedData stores JSON with an EX ttl (default 300s)', async () => {
    mockEnv({ KV_REST_API_URL: KV_URL, KV_REST_API_TOKEN: KV_TOKEN });
    const fetchMock = mockFetch(['OK']);
    const { setCachedData } = await import('./rateLimiter');

    await setCachedData('analytics:u1', { users: 3 });
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string
    ) as unknown[];
    expect(body[0]).toBe('set');
    expect(body[1]).toBe('analytics:u1');
    expect(JSON.parse(body[2] as string)).toEqual({ users: 3 });
    expect(body[3]).toBe('EX');
    expect(body[4]).toBe(300);
  });

  it('getCachedData parses hits and returns null on miss', async () => {
    mockEnv({ KV_REST_API_URL: KV_URL, KV_REST_API_TOKEN: KV_TOKEN });
    const fetchMock = mockFetch([JSON.stringify({ users: 3 })]);
    const { getCachedData } = await import('./rateLimiter');

    expect(await getCachedData('analytics:u1')).toEqual({ users: 3 });
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string
    ) as unknown[];
    expect(body).toEqual(['get', 'analytics:u1']);

    // miss: Upstash returns null
    mockFetch([null]);
    expect(await getCachedData('analytics:missing')).toBeNull();
  });

  it('cache helpers fail soft: no config or network error never breaks the route', async () => {
    mockEnv({});
    const fetchMock = mockFetch([]);
    const { getCachedData, setCachedData } = await import('./rateLimiter');
    expect(await getCachedData('k')).toBeNull();
    await setCachedData('k', { a: 1 });
    expect(fetchMock).not.toHaveBeenCalled();

    mockEnv({ KV_REST_API_URL: KV_URL, KV_REST_API_TOKEN: KV_TOKEN });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    expect(await getCachedData('k')).toBeNull();
    await expect(setCachedData('k', { a: 1 })).resolves.toBeUndefined();
  });
});
