import { describe, it, expect } from 'vitest';
import { shouldRemind, REMINDER_WINDOW_DAYS } from './reminderPolicy.ts';

// Ticket #22: the scheduled reminder path selected EVERY incomplete request
// (including ones with no expiry at all — the sevenDays window was computed
// but never used) and filtered on a column that did not exist. This policy
// is the single source of truth for "does this request get a nudge now".

const now = new Date('2026-12-13T09:00:00Z');
const days = (n: number) => new Date(now.getTime() + n * 86400_000).toISOString();

describe('shouldRemind', () => {
  it('reminds when expiry is inside the window', () => {
    expect(
      shouldRemind({ expires_at: days(3), last_reminder_sent: null }, now)
    ).toBe(true);
  });

  it('does NOT remind for documents expiring far in the future', () => {
    expect(
      shouldRemind({ expires_at: days(30), last_reminder_sent: null }, now)
    ).toBe(false);
  });

  it('does NOT remind when there is no expiry date (nothing to warn about)', () => {
    expect(shouldRemind({ expires_at: null, last_reminder_sent: null }, now)).toBe(false);
  });

  it('does NOT remind for already-expired requests', () => {
    expect(
      shouldRemind({ expires_at: days(-1), last_reminder_sent: null }, now)
    ).toBe(false);
  });

  it('does NOT remind for completed requests', () => {
    expect(
      shouldRemind(
        { expires_at: days(3), last_reminder_sent: null, completed_at: now.toISOString() },
        now
      )
    ).toBe(false);
  });

  it('spam-guards: no second reminder within 48 hours', () => {
    expect(
      shouldRemind({ expires_at: days(3), last_reminder_sent: days(-1) }, now)
    ).toBe(false);
    expect(
      shouldRemind({ expires_at: days(3), last_reminder_sent: days(-3) }, now)
    ).toBe(true);
  });

  it('the window is 7 days', () => {
    expect(REMINDER_WINDOW_DAYS).toBe(7);
    expect(shouldRemind({ expires_at: days(7), last_reminder_sent: null }, now)).toBe(true);
    expect(shouldRemind({ expires_at: days(8), last_reminder_sent: null }, now)).toBe(false);
  });
});
