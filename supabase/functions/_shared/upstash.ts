// Upstash Redis over its plain REST API: one POST per command
// (["zcard", key] -> { result }). Shared by rateLimiter and test-redis.
//
// Why not the SDK: deno.land/x/upstash_redis's dependency chain reaches
// denopkg.com, whose TLS certificate does not match (broken/poisoned DNS
// path) — every edge worker failed to BOOT with BOOT_ERROR, taking all 20
// functions down (caught by the e2e boot check). Plain fetch has no
// transitive imports at all.

export async function upstashCommand(
  redisUrl: string,
  redisToken: string,
  command: unknown[]
): Promise<unknown> {
  const response = await fetch(redisUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${redisToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  if (!response.ok) {
    throw new Error(`Upstash ${String(command[0])} failed: HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { result?: unknown; error?: string };
  if (payload.error) throw new Error(`Upstash error: ${payload.error}`);
  return payload.result;
}
