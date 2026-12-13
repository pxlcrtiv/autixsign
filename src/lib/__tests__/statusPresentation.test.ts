import { describe, it, expect } from 'vitest';
import { documentStatusColor, documentStatusVariant, statusBadgeVariant } from '../statusPresentation.ts';

// Ticket #23: 'getStatusColor' was redefined in three pages serving TWO
// different domains — document status -> tailwind background classes, and
// transaction/subscription status -> Badge variants. Honest names, one home.

describe('documentStatusColor', () => {
  it('maps document statuses to background classes', () => {
    expect(documentStatusColor('completed')).toBe('bg-green-500');
    expect(documentStatusColor('sent')).toBe('bg-blue-500');
    expect(documentStatusColor('draft')).toBe('bg-gray-500');
    // signed/cancelled are valid DocumentStatus values with no colour —
    // legacy behaviour: they fall back to gray (pinned so it stays honest)
    expect(documentStatusColor('signed')).toBe('bg-gray-500');
    expect(documentStatusColor('cancelled')).toBe('bg-gray-500');
    expect(documentStatusColor('anything-else')).toBe('bg-gray-500');
  });

  it('maps document statuses to Badge variants (admin dashboard)', () => {
    expect(documentStatusVariant('completed')).toBe('default');
    expect(documentStatusVariant('signed')).toBe('secondary');
    expect(documentStatusVariant('sent')).toBe('outline');
    expect(documentStatusVariant('draft')).toBe('secondary');
  });
});

describe('statusBadgeVariant', () => {
  it('maps payment/subscription statuses to Badge variants', () => {
    expect(statusBadgeVariant('completed')).toBe('default');
    expect(statusBadgeVariant('active')).toBe('default');
    expect(statusBadgeVariant('pending')).toBe('secondary');
    expect(statusBadgeVariant('cancelled')).toBe('secondary');
    expect(statusBadgeVariant('failed')).toBe('destructive');
    expect(statusBadgeVariant('expired')).toBe('destructive');
    expect(statusBadgeVariant('refunded')).toBe('outline');
    expect(statusBadgeVariant('unknown')).toBe('outline');
  });
});
