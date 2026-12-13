// Plan → document-limit mapping (ticket #23). The ternary chain was
// copy-pasted three times (Dashboard x2, Upload) with identical semantics.

/** Mirrors the profiles.subscription_status CHECK constraint. */
export type SubscriptionPlan = 'free' | 'monthly' | 'bimonthly' | 'annual';

export const PLAN_DOCUMENT_LIMITS: Record<SubscriptionPlan, number> = {
  free: 2,
  monthly: 100,
  bimonthly: 200,
  // Legacy ternary fell through to the catch-all for 'annual' — same value,
  // now explicit instead of accidental.
  annual: 1500,
};

/** Legacy catch-all: unknown or missing plans got the most generous cap. */
export const DEFAULT_DOCUMENT_LIMIT = 1500;

export function documentLimitFor(plan: string | null | undefined): number {
  if (!plan) return DEFAULT_DOCUMENT_LIMIT;
  // The DB column is free text; cast at the boundary — unknown values
  // miss the map and fall through to the legacy default.
  return PLAN_DOCUMENT_LIMITS[plan as SubscriptionPlan] ?? DEFAULT_DOCUMENT_LIMIT;
}
