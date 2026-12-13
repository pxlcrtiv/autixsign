// Document usage against the plan limit (ticket #39 item 2) — extracted
// verbatim from useDashboardData's getSubscriptionProgress: the value the
// <Progress> bar and the "x / y" label both render.

import { documentLimitFor } from './planLimits';

/**
 * @param documentCount how many documents the user has
 * @param plan          profiles.subscription_status (unknown values fall
 *                      through to the legacy default limit, as before)
 * @returns percentage 0–100, capped
 */
export function subscriptionProgress(
  documentCount: number,
  plan: string | null | undefined
): number {
  const maxDocuments = documentLimitFor(plan);
  return Math.min((documentCount / maxDocuments) * 100, 100);
}
