import { describe, it, expect } from 'vitest';
import { mapCertificateRow, type CertificateRow } from '../certificates';

// Ticket #50: the admin modal read `certificate.type` / `documentTitle` off
// an edge-function response whose route never existed. The data lives on the
// certificates ROW (RLS lets senders/recipients/admins read it directly) —
// this mapper is the typed seam between the row and the modal.

const baseRow: CertificateRow = {
  id: 'cert-1',
  status: 'valid',
  generated_at: '2026-01-01T00:00:00Z',
  hash_value: 'abc123',
  type: 'standard',
  certificate_data: { documentTitle: 'Contract for Signing' },
};

describe('mapCertificateRow', () => {
  it('maps the row fields the modal reads', () => {
    const mapped = mapCertificateRow(baseRow);
    expect(mapped).toEqual({
      id: 'cert-1',
      status: 'valid',
      documentTitle: 'Contract for Signing',
      created_at: '2026-01-01T00:00:00Z',
      hash: 'abc123',
      type: 'standard',
      verificationLevel: undefined,
      blockchain_timestamp: undefined,
    });
  });

  it('coerces an unknown/missing type to standard (DB CHECK allows only the two)', () => {
    expect(mapCertificateRow({ ...baseRow, type: null }).type).toBe('standard');
    expect(mapCertificateRow({ ...baseRow, type: 'something-else' as never }).type).toBe('standard');
    expect(mapCertificateRow({ ...baseRow, type: 'enhanced' }).type).toBe('enhanced');
  });

  it('survives rows with no certificate_data payload', () => {
    const mapped = mapCertificateRow({ ...baseRow, certificate_data: null });
    expect(mapped.documentTitle).toBe('');
    expect(mapped.id).toBe('cert-1');
    expect(mapped.hash).toBe('abc123');
  });

  it('carries verification metadata when the payload has it', () => {
    const mapped = mapCertificateRow({
      ...baseRow,
      type: 'enhanced',
      certificate_data: {
        documentTitle: 'Contract',
        verificationLevel: 'advanced',
        blockchain_timestamp: '2026-01-02T00:00:00Z',
      },
    });
    expect(mapped.type).toBe('enhanced');
    expect(mapped.verificationLevel).toBe('advanced');
    expect(mapped.blockchain_timestamp).toBe('2026-01-02T00:00:00Z');
  });
});
