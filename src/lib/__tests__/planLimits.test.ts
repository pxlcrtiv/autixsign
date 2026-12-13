import { describe, it, expect } from 'vitest';
import { documentLimitFor, DEFAULT_DOCUMENT_LIMIT } from '../planLimits.ts';

// Ticket #23: the plan->document-limit ternary chain was copy-pasted three
// times (Dashboard x2, Upload) with identical semantics.

describe('documentLimitFor', () => {
  it('maps every known plan', () => {
    expect(documentLimitFor('free')).toBe(2);
    expect(documentLimitFor('monthly')).toBe(100);
    expect(documentLimitFor('bimonthly')).toBe(200);
    // annual used to fall through accidentally; now explicit, same value
    expect(documentLimitFor('annual')).toBe(1500);
  });

  it('falls back to the default for unknown or missing plans (preserves legacy behaviour)', () => {
    expect(documentLimitFor('yearly')).toBe(DEFAULT_DOCUMENT_LIMIT);
    expect(documentLimitFor(null)).toBe(DEFAULT_DOCUMENT_LIMIT);
    expect(documentLimitFor(undefined)).toBe(DEFAULT_DOCUMENT_LIMIT);
    expect(documentLimitFor('')).toBe(DEFAULT_DOCUMENT_LIMIT);
  });

  it('the default is the legacy catch-all value', () => {
    expect(DEFAULT_DOCUMENT_LIMIT).toBe(1500);
  });
});
