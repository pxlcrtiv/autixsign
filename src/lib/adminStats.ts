// Admin dashboard stats (ticket #39 item 2) — extracted verbatim from
// useAdminData's fetchAdminData so the numbers on the admin dashboard are
// unit-testable instead of hiding in a 476-line hook.

export interface AdminStats {
  totalUsers: number;
  totalDocuments: number;
  activeSubscriptions: number;
  monthlyRevenue: number;
}

/** The profile fields the calculation reads. */
export interface StatsUser {
  subscription_status?: string | null;
}

/**
 * @param users  rows from `profiles` (null/undefined when the fetch failed —
 *               tolerated exactly as the hook always did)
 * @param documents rows the admin loaded (only the count matters)
 */
export function computeAdminStats(
  users: ReadonlyArray<StatsUser> | null | undefined,
  documents: ReadonlyArray<unknown>
): AdminStats {
  const activeSubscriptions =
    users?.filter((u) => u.subscription_status !== 'free').length || 0;

  return {
    totalUsers: users?.length || 0,
    totalDocuments: documents.length,
    activeSubscriptions,
    // Deliberately simplified model, unchanged from the hook (ADR-worthy?
    // no — see issue #39: this is a stopgap until revenue is computed from
    // payment_transactions).
    monthlyRevenue: activeSubscriptions * 40,
  };
}
