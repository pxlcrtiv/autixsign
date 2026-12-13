import { describe, it, expect, vi } from 'vitest';
import { authenticateCaller, resolveUserByToken } from './auth.ts';

// Ticket #19: every edge function that authenticates a caller must share ONE
// preamble. These tests pin its contract before the ten call sites migrate.

const makeReq = (authorization?: string) =>
  new Request('https://example.test/fn', {
    headers: authorization ? { Authorization: authorization } : {},
  });

const fakeUser = { id: 'user-1', email: 'a@b.c' };

const makeFactory = (user: typeof fakeUser | null) =>
  vi.fn((_url: string, _key: string, _opts: unknown) => ({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }) },
  }));

describe('authenticateCaller', () => {
  it('returns null without an Authorization header and never builds a client', async () => {
    const factory = makeFactory(fakeUser);
    const result = await authenticateCaller(makeReq(), {
      url: 'https://x.test',
      key: 'k',
      createClientFn: factory as never,
    });
    expect(result).toBeNull();
    expect(factory).not.toHaveBeenCalled();
  });

  it('returns the user and a client carrying the request credentials', async () => {
    const factory = makeFactory(fakeUser);
    const result = await authenticateCaller(makeReq('Bearer tok'), {
      url: 'https://x.test',
      key: 'service-key',
      createClientFn: factory as never,
    });
    expect(result?.user.id).toBe('user-1');
    expect(factory).toHaveBeenCalledWith(
      'https://x.test',
      'service-key',
      expect.objectContaining({
        global: { headers: { Authorization: 'Bearer tok' } },
      })
    );
  });

  it('returns null when the token is invalid (getUser yields no user)', async () => {
    const factory = makeFactory(null);
    const result = await authenticateCaller(makeReq('Bearer bad'), {
      url: 'https://x.test',
      key: 'k',
      createClientFn: factory as never,
    });
    expect(result).toBeNull();
  });

  it('returns null when configuration is missing (no header to fall back on)', async () => {
    const factory = makeFactory(fakeUser);
    const result = await authenticateCaller(makeReq('Bearer tok'), {
      url: '',
      key: '',
      createClientFn: factory as never,
    });
    expect(result).toBeNull();
    expect(factory).not.toHaveBeenCalled();
  });

  it('builds with the service-role key by default (the layer convention, ADR-0003)', async () => {
    const factory = makeFactory(fakeUser);
    const prev = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'from-env-service';
    process.env.SUPABASE_URL = 'https://env.test';
    try {
      await authenticateCaller(makeReq('Bearer tok'), { createClientFn: factory as never });
      expect(factory).toHaveBeenCalledWith(
        'https://env.test',
        'from-env-service',
        expect.anything()
      );
    } finally {
      if (prev === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prev;
      delete process.env.SUPABASE_URL;
    }
  });
});

describe('resolveUserByToken', () => {
  it('resolves a user from an explicit bearer token', async () => {
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: fakeUser }, error: null }) },
    };
    const user = await resolveUserByToken('tok', client as never);
    expect(user?.id).toBe('user-1');
    expect(client.auth.getUser).toHaveBeenCalledWith('tok');
  });

  it('returns null when the token is rejected', async () => {
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: new Error('bad') }) },
    };
    expect(await resolveUserByToken('bad', client as never)).toBeNull();
  });
});
