// One place that calls a sibling edge function with the FUNCTION_SECRET
// bearer (issue #46: this shape was copy-pasted five times in
// complete-signature alone).

export interface EdgeFunctionCall {
  ok: boolean;
  status: number;
  text: string;
  /** Parsed JSON body, or null when the body is not valid JSON. */
  json<T>(): T | null;
}

/** Deno in the edge runtime, process.env under vitest (same as _shared/auth.ts). */
function envGet(key: string): string | undefined {
  const g = globalThis as {
    Deno?: { env: { get(k: string): string | undefined } };
    process?: { env: Record<string, string | undefined> };
  };
  return g.Deno?.env.get(key) ?? g.process?.env[key];
}

export async function callEdgeFunction(
  name: string,
  body: unknown
): Promise<EdgeFunctionCall> {
  const response = await fetch(
    `${envGet('SUPABASE_URL')}/functions/v1/${name}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${envGet('FUNCTION_SECRET')}`,
      },
      body: JSON.stringify(body),
    }
  );
  const text = await response.text();
  return {
    ok: response.ok,
    status: response.status,
    text,
    json<T>(): T | null {
      try {
        return JSON.parse(text) as T;
      } catch {
        // A 2xx with a non-JSON body used to throw into the caller's catch
        // (which logged it); keep that visibility instead of a silent null.
        console.warn(`callEdgeFunction(${name}): response was not valid JSON:`, text.slice(0, 200));
        return null;
      }
    },
  };
}
