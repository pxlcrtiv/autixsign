import { describe, it, expect } from 'vitest';
import { computeAdminStats } from '../adminStats';

// Ticket #39 item 2: the admin hook's stats block (fetchAdminData) was
// inline arithmetic inside a 476-line hook with no coverage. Extracted
// verbatim — including its null-tolerance and the deliberately simplified
// revenue model — so the numbers on the admin dashboard are pinned.

describe('computeAdminStats', () => {
  it('counts users, documents and paid subscriptions', () => {
    const stats = computeAdminStats(
      [
        { subscription_status: 'free' },
        { subscription_status: 'monthly' },
        { subscription_status: 'annual' },
      ],
      [{ id: 'd1' }, { id: 'd2' }]
    );

    expect(stats).toEqual({
      totalUsers: 3,
      totalDocuments: 2,
      activeSubscriptions: 2,
      monthlyRevenue: 80, // 2 active * 40 — the hook's simplified model
    });
  });

  it('treats a missing or null users result as zeros (fetch failure tolerance)', () => {
    expect(computeAdminStats(null, [])).toEqual({
      totalUsers: 0,
      totalDocuments: 0,
      activeSubscriptions: 0,
      monthlyRevenue: 0,
    });
    expect(computeAdminStats(undefined, [{ id: 'd1' }]).totalUsers).toBe(0);
    expect(computeAdminStats(undefined, [{ id: 'd1' }]).totalDocuments).toBe(1);
  });

  it('counts every non-free status as an active subscription', () => {
    const stats = computeAdminStats(
      [
        { subscription_status: null },
        { subscription_status: 'bimonthly' },
        { subscription_status: 'free' },
      ],
      []
    );
    expect(stats.activeSubscriptions).toBe(2);
    expect(stats.monthlyRevenue).toBe(80);
  });
});
