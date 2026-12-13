// Expiration-reminder policy (ticket #22) — the single source of truth for
// "does this request get a nudge right now". The scheduled handler's query
// fetches candidates; this predicate decides precisely, so the rules live in
// one testable place instead of a PostgREST filter string.

export const REMINDER_WINDOW_DAYS = 7;
export const REMINDER_COOLDOWN_HOURS = 48;

export interface ReminderCandidate {
  /** null = the request has no deadline; nothing to warn about. */
  expires_at: string | null;
  last_reminder_sent: string | null;
  completed_at?: string | null;
}

export function shouldRemind(candidate: ReminderCandidate, now: Date): boolean {
  if (candidate.completed_at) return false;
  if (!candidate.expires_at) return false;

  const expiry = new Date(candidate.expires_at).getTime();
  if (Number.isNaN(expiry)) return false;
  if (expiry <= now.getTime()) return false; // already past due

  const daysLeft = (expiry - now.getTime()) / 86_400_000;
  if (daysLeft > REMINDER_WINDOW_DAYS) return false; // not approaching yet

  if (candidate.last_reminder_sent) {
    const lastSent = new Date(candidate.last_reminder_sent).getTime();
    const cooldownMs = REMINDER_COOLDOWN_HOURS * 3_600_000;
    if (!Number.isNaN(lastSent) && now.getTime() - lastSent < cooldownMs) {
      return false; // recently reminded — no spam
    }
  }

  return true;
}
