// Admin dashboard stats (ticket #39 item 2, revenue by ticket #55) —
// extracted from useAdminData's fetchAdminData so the numbers on the
// admin dashboard are unit-testable instead of hiding in a hook.

export interface AdminStats {
  totalUsers: number;
  totalDocuments: number;
  activeSubscriptions: number;
  /**
   * Completed payment_transactions created in the current calendar month
   * (UTC), summed PER CURRENCY — the Paystack webhook records NGN while
   * the schema default is USD, so one blended number would be wrong by
   * orders of magnitude. Empty map = no completed payments this month.
   */
  revenueThisMonth: Record<string, number>;
}

/** The profile fields the calculation reads. */
export interface StatsUser {
  subscription_status?: string | null;
}

/** The payment fields the revenue calculation reads. */
export interface StatsPayment {
  amount: number;
  currency: string;
  status: string;
  created_at: string;
}

function roundToCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** UTC bounds of the calendar month containing `now` (start inclusive, end exclusive). */
function utcMonthBounds(now: Date): [number, number] {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return [start, end];
}

/**
 * @param users     rows from `profiles` (null/undefined when the fetch
 *                  failed — tolerated exactly as the hook always did)
 * @param documents rows the admin loaded (only the count matters)
 * @param payments  payment_transactions rows (the hook fetches them all;
 *                  status + month filtering happens here so it is testable)
 * @param now       injectable clock (tests pin the month)
 */
export function computeAdminStats(
  users: ReadonlyArray<StatsUser> | null | undefined,
  documents: ReadonlyArray<unknown>,
  payments: ReadonlyArray<StatsPayment> = [],
  now: Date = new Date()
): AdminStats {
  const activeSubscriptions =
    users?.filter((u) => u.subscription_status !== 'free').length || 0;

  const [monthStart, nextMonthStart] = utcMonthBounds(now);
  const revenueThisMonth: Record<string, number> = {};
  for (const payment of payments) {
    if (payment.status !== 'completed') continue;
    const createdAt = new Date(payment.created_at).getTime();
    // NaN comparisons are all false — a malformed timestamp would slip
    // through both guards and inflate revenue (spec review of #55).
    if (!Number.isFinite(createdAt)) continue;
    if (createdAt < monthStart || createdAt >= nextMonthStart) continue;
    const currency = payment.currency || 'USD';
    revenueThisMonth[currency] = roundToCents(
      (revenueThisMonth[currency] ?? 0) + payment.amount
    );
  }

  return {
    totalUsers: users?.length || 0,
    totalDocuments: documents.length,
    activeSubscriptions,
    revenueThisMonth,
  };
}
