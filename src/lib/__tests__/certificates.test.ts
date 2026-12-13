import { describe, it, expect, vi } from 'vitest';
import {
  mapCertificateRow,
  fetchCertificateTypesForDocuments,
  type CertificateRow,
} from '../certificates';

// Ticket #50: the admin modal read `certificate.type` / `documentTitle` off
// an edge-function response whose route never existed. The data lives on the
// certificates ROW (RLS lets senders/recipients/admins read it directly) —
// this mapper is the typed seam between the row and the modal.

const baseRow: CertificateRow = {
  id: 'cert-1',
  status: 'valid',
  generated_at: '2026-01-01T00:00:00Z',
  expires_at: '2027-01-01T00:00:00Z',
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

describe('fetchCertificateTypesForDocuments', () => {
  const makeClient = (rows: Array<{ document_id: string | null; type: string | null; generated_at?: string }> | null, error: { message: string } | null = null) => {
    const inFn = vi.fn().mockResolvedValue({ data: rows, error });
    const selectFn = vi.fn().mockReturnValue({ in: inFn });
    const fromFn = vi.fn().mockReturnValue({ select: selectFn });
    return { client: { from: fromFn }, inFn, fromFn };
  };

  it('returns a document_id -> type map from ONE query (was N dead edge calls)', async () => {
    const { client, inFn } = makeClient([
      { document_id: 'd1', type: 'standard' },
      { document_id: 'd2', type: 'enhanced' },
      { document_id: null, type: 'standard' },
    ]);
    const map = await fetchCertificateTypesForDocuments(client, ['d1', 'd2']);
    expect(inFn).toHaveBeenCalledWith('document_id', ['d1', 'd2']);
    expect(map).toEqual({ d1: 'standard', d2: 'enhanced' });
  });

  it('coerces unknown types and survives query errors', async () => {
    const { client } = makeClient([{ document_id: 'd1', type: 'weird' }]);
    expect(await fetchCertificateTypesForDocuments(client, ['d1'])).toEqual({ d1: 'standard' });

    const failing = makeClient(null, { message: 'boom' });
    expect(await fetchCertificateTypesForDocuments(failing.client, ['d1'])).toEqual({});
  });

  it('prefers the NEWEST certificate when a document has several (spec follow-up)', async () => {
    const { client, inFn } = makeClient([
      { document_id: 'd1', type: 'standard', generated_at: '2026-01-01T00:00:00Z' },
      { document_id: 'd1', type: 'enhanced', generated_at: '2026-06-01T00:00:00Z' },
      { document_id: 'd1', type: 'standard', generated_at: '2025-01-01T00:00:00Z' },
    ]);
    const map = await fetchCertificateTypesForDocuments(client, ['d1']);
    expect(map).toEqual({ d1: 'enhanced' });
    expect(inFn).toHaveBeenCalledWith('document_id', ['d1']);
  });

  it('short-circuits without querying when no document is completed', async () => {
    const { client, fromFn } = makeClient([]);
    expect(await fetchCertificateTypesForDocuments(client, [])).toEqual({});
    expect(fromFn).not.toHaveBeenCalled();
  });
});

describe('mapCertificateRow expiry coercion (spec #50: drifted from old getCertificate)', () => {
  const NOW = new Date('2026-06-15T00:00:00Z');

  it('reports an expired-but-valid row as expired, like the old edge route did', () => {
    const mapped = mapCertificateRow(
      { ...baseRow, status: 'valid', expires_at: '2026-06-01T00:00:00Z' },
      NOW
    );
    expect(mapped.status).toBe('expired');
  });

  it('leaves a valid row with a future expiry alone', () => {
    const mapped = mapCertificateRow(
      { ...baseRow, status: 'valid', expires_at: '2026-07-01T00:00:00Z' },
      NOW
    );
    expect(mapped.status).toBe('valid');
  });

  it('does not resurrect revoked rows and tolerates a missing expiry', () => {
    expect(
      mapCertificateRow({ ...baseRow, status: 'revoked', expires_at: '2026-01-01T00:00:00Z' }, NOW).status
    ).toBe('revoked');
    expect(
      mapCertificateRow({ ...baseRow, expires_at: null }, NOW).status
    ).toBe('valid');
  });

  it('defaults to wall-clock now when no reference time is given', () => {
    const past = { ...baseRow, expires_at: '2000-01-01T00:00:00Z' };
    expect(mapCertificateRow(past).status).toBe('expired');
    const future = { ...baseRow, expires_at: '2999-01-01T00:00:00Z' };
    expect(mapCertificateRow(future).status).toBe('valid');
  });
});
