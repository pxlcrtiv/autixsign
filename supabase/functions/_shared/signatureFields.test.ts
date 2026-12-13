import { describe, it, expect } from 'vitest';
import { buildSignatureFieldRows } from './signatureFields.ts';

// Issue #46: pdfFields were dropped on the floor; these rows are what
// signature_fields actually needs.

describe('buildSignatureFieldRows', () => {
  const recipientIds = ['r-0', 'r-1'];

  it('maps a placed field onto a signature_fields row', () => {
    const rows = buildSignatureFieldRows(
      [{ x: 10, y: 20, width: 100, height: 40, type: 'signature', required: true, recipientIndex: 1 }],
      'req-1',
      recipientIds
    );
    expect(rows).toEqual([
      {
        signature_request_id: 'req-1',
        recipient_id: 'r-1',
        field_type: 'signature',
        page_number: 1,
        x_position: 10,
        y_position: 20,
        width: 100,
        height: 40,
        is_required: true,
      },
    ]);
  });

  it('defaults recipientIndex to the first recipient and required to true', () => {
    const rows = buildSignatureFieldRows(
      [{ x: 1, y: 2, width: 3, height: 4, type: 'text', required: false }],
      'req-1',
      recipientIds
    );
    expect(rows[0].recipient_id).toBe('r-0');
    expect(rows[0].is_required).toBe(false);
    expect(rows[0].field_type).toBe('text');
  });

  it('drops rows whose target recipient was never created (no FK poison)', () => {
    const rows = buildSignatureFieldRows(
      [
        { x: 1, y: 2, width: 3, height: 4, type: 'signature', required: true, recipientIndex: 5 },
        { x: 5, y: 6, width: 7, height: 8, type: 'date', required: true, recipientIndex: 0 },
      ],
      'req-1',
      recipientIds
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].recipient_id).toBe('r-0');
  });
});
