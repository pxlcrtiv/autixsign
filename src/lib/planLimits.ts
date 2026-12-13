// Plan → document-limit mapping (ticket #23). The ternary chain was
// copy-pasted three times (Dashboard x2, Upload) with identical semantics.

export const PLAN_DOCUMENT_LIMITS: Record<string, number> = {
  free: 2,
  monthly: 100,
  bimonthly: 200,
};

/** Legacy catch-all: unknown or missing plans got the most generous cap. */
export const DEFAULT_DOCUMENT_LIMIT = 1500;

export function documentLimitFor(plan: string | null | undefined): number {
  if (!plan) return DEFAULT_DOCUMENT_LIMIT;
  return PLAN_DOCUMENT_LIMITS[plan] ?? DEFAULT_DOCUMENT_LIMIT;
}
