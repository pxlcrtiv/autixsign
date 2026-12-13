import { describe, it, expect } from 'vitest';
import { subscriptionProgress } from '../subscriptionProgress';

// Ticket #39 item 2: getSubscriptionProgress lived inside the 494-line
// dashboard hook with no coverage. Extracted verbatim: usage against the
// plan's document limit, capped at 100 — the value the <Progress> bar and
// the "x / y" label both render.

describe('subscriptionProgress', () => {
  it('is 0 with no documents', () => {
    expect(subscriptionProgress(0, 'free')).toBe(0);
  });

  it('scales linearly against the plan limit', () => {
    // free plan allows 2 documents
    expect(subscriptionProgress(1, 'free')).toBe(50);
    expect(subscriptionProgress(2, 'free')).toBe(100);
  });

  it('caps at 100 when usage exceeds the limit', () => {
    expect(subscriptionProgress(9, 'free')).toBe(100);
  });

  it('falls back to the default limit for unknown plans (legacy behaviour)', () => {
    // unknown plan -> DEFAULT_DOCUMENT_LIMIT (1500): half full = 50%
    expect(subscriptionProgress(750, 'not-a-plan')).toBe(50);
  });
});
