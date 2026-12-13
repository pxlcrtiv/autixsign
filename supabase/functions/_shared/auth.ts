// Shared authentication preamble for edge functions (ticket #19).
//
// Ten functions authenticate a caller; before this module they did it three
// different ways (client built from the request header, explicit bearer token
// on an existing client, private getUserFromAuth helpers in the two Hono
// functions). One module, two entry points, one contract: a resolved caller
// or null — the call site keeps its own 401/throw style.
//
// Key convention (documented in ADR-0003): this layer authenticates the
// caller's JWT on a SERVICE-ROLE client — every existing function ran that
// way; identity comes from the caller's token, and authorization (ownership,
// admin role) is enforced in the queries themselves. Override with `key` for
// anon-scoped callers.
//
// The `@supabase/supabase-js` specifier resolves through Supabase's default
// import map at deploy time and through node_modules under vitest, so this
// module is testable (see auth.test.ts).

import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient, User } from "@supabase/supabase-js";

export interface AuthenticatedCaller {
  user: User;
  /** Client carrying the caller's credentials (service role by default). */
  client: SupabaseClient;
}

export interface AuthOptions {
  url?: string;
  /** Key the client is built with. Defaults to SUPABASE_SERVICE_ROLE_KEY. */
  key?: string;
  createClientFn?: typeof createClient;
}

function envGet(key: string): string | undefined {
  const g = globalThis as {
    Deno?: { env: { get(k: string): string | undefined } };
    process?: { env: Record<string, string | undefined> };
  };
  return g.Deno?.env.get(key) ?? g.process?.env[key];
}

/**
 * Resolve the caller from the request's Authorization header. Returns null
 * when the header is missing, the environment is unconfigured, or the token
 * is invalid.
 */
export async function authenticateCaller(
  req: Request,
  opts: AuthOptions = {}
): Promise<AuthenticatedCaller | null> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;

  const url = opts.url ?? envGet("SUPABASE_URL");
  const key =
    opts.key ?? envGet("SUPABASE_SERVICE_ROLE_KEY") ?? envGet("SUPABASE_ANON_KEY");
  if (!url || !key) return null;

  const makeClient = opts.createClientFn ?? createClient;
  const client = makeClient(url, key, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data } = await client.auth.getUser();
  return data.user ? { user: data.user, client } : null;
}

/**
 * Resolve a caller from an explicit bearer token against an existing client
 * (for call sites that already hold a client, e.g. the module-level service
 * clients of the former Hono functions).
 */
/** Anything with a Supabase-shaped getUser — lets narrow helper clients
 *  (e.g. rateLimiter's) share the path without casts. */
export interface TokenValidatingClient {
  auth: {
    getUser(
      token?: string
    ): Promise<{ data: { user: User | null }; error: { message: string } | null }>;
  };
}

export async function resolveUserByToken(
  token: string,
  client: TokenValidatingClient
): Promise<User | null> {
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}
