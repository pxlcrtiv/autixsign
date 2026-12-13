import { describe, it, expect } from 'vitest';
import { computeAdminStats } from '../adminStats';

// Ticket #55: monthlyRevenue was `activeSubscriptions * 40` — a placeholder
// that shipped with the admin split. It now sums completed
// payment_transactions created in the CURRENT CALENDAR MONTH (UTC), kept
// per currency: the Paystack webhook records NGN while the schema default
// is USD, so a single blended number would be wrong by ~1500×.

const NOW = new Date('2026-06-15T12:00:00Z');

const payment = (
  status: string,
  currency: string,
  amount: number,
  created_at: string
) => ({ status, currency, amount, created_at });

describe('computeAdminStats', () => {
  it('counts users, documents and paid subscriptions', () => {
    const stats = computeAdminStats(
      [
        { subscription_status: 'free' },
        { subscription_status: 'monthly' },
        { subscription_status: 'annual' },
      ],
      [{ id: 'd1' }, { id: 'd2' }],
      [],
      NOW
    );

    expect(stats.totalUsers).toBe(3);
    expect(stats.totalDocuments).toBe(2);
    expect(stats.activeSubscriptions).toBe(2);
  });

  it('treats a missing or null users result as zeros (fetch failure tolerance)', () => {
    expect(computeAdminStats(null, [], [], NOW)).toEqual({
      totalUsers: 0,
      totalDocuments: 0,
      activeSubscriptions: 0,
      revenueThisMonth: {},
    });
    expect(computeAdminStats(undefined, [{ id: 'd1' }], [], NOW).totalUsers).toBe(0);
    expect(computeAdminStats(undefined, [{ id: 'd1' }], [], NOW).totalDocuments).toBe(1);
  });

  it('counts every non-free status as an active subscription', () => {
    const stats = computeAdminStats(
      [
        { subscription_status: null },
        { subscription_status: 'bimonthly' },
        { subscription_status: 'free' },
      ],
      [],
      [],
      NOW
    );
    expect(stats.activeSubscriptions).toBe(2);
  });

  it('sums completed payments of the current month PER CURRENCY', () => {
    const stats = computeAdminStats(
      null,
      [],
      [
        payment('completed', 'NGN', 500, '2026-06-01T00:00:00Z'),
        payment('completed', 'NGN', 250, '2026-06-20T10:00:00Z'),
        payment('completed', 'USD', 10, '2026-06-30T23:59:59Z'),
      ],
      NOW
    );
    expect(stats.revenueThisMonth).toEqual({ NGN: 750, USD: 10 });
  });

  it('excludes every other status and every other month (UTC calendar)', () => {
    const stats = computeAdminStats(
      null,
      [],
      [
        payment('pending', 'NGN', 999, '2026-06-10T00:00:00Z'),
        payment('failed', 'USD', 888, '2026-06-10T00:00:00Z'),
        payment('refunded', 'USD', 777, '2026-06-10T00:00:00Z'),
        payment('completed', 'USD', 666, '2026-05-31T23:59:59Z'), // previous month
        payment('completed', 'USD', 555, '2026-07-01T00:00:00Z'), // next month
      ],
      NOW
    );
    expect(stats.revenueThisMonth).toEqual({});
  });

  it('includes the exact month boundary (00:00:00Z on the 1st)', () => {
    const stats = computeAdminStats(
      null,
      [],
      [payment('completed', 'USD', 42, '2026-06-01T00:00:00Z')],
      NOW
    );
    expect(stats.revenueThisMonth).toEqual({ USD: 42 });
  });

  it('rounds float drift to cents', () => {
    const stats = computeAdminStats(
      null,
      [],
      [
        payment('completed', 'USD', 0.1, '2026-06-02T00:00:00Z'),
        payment('completed', 'USD', 0.2, '2026-06-03T00:00:00Z'),
      ],
      NOW
    );
    expect(stats.revenueThisMonth).toEqual({ USD: 0.3 });
  });

  it('excludes rows with a malformed created_at (NaN must never count)', () => {
    const stats = computeAdminStats(
      null,
      [],
      [
        payment('completed', 'USD', 999, 'not-a-date'),
        payment('completed', 'USD', 1, '2026-06-05T00:00:00Z'),
      ],
      NOW
    );
    expect(stats.revenueThisMonth).toEqual({ USD: 1 });
  });

  it('rolls the UTC calendar over December (spec review pin)', () => {
    const dec = new Date('2026-12-15T00:00:00Z');
    const stats = computeAdminStats(
      null,
      [],
      [
        payment('completed', 'USD', 10, '2026-12-01T00:00:00Z'), // in
        payment('completed', 'USD', 20, '2026-11-30T23:59:59Z'), // Nov out
        payment('completed', 'USD', 40, '2027-01-01T00:00:00Z'), // next year out
      ],
      dec
    );
    expect(stats.revenueThisMonth).toEqual({ USD: 10 });
  });
});
