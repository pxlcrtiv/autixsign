// Certificate reads for the admin/owner UI (ticket #50).
//
// The old flow invoked `generate-certificate/get-certificate` — a route that
// never existed (and would have demanded FUNCTION_SECRET anyway). The
// certificates table has RLS for exactly these readers (sender / recipient /
// admin), so the frontend reads the row directly and maps it here.

/** Row shape the mapper consumes (the generated types lag the schema). */
export interface CertificateRow {
  id: string;
  status: string;
  generated_at: string;
  hash_value: string;
  type: string | null;
  certificate_data: {
    documentTitle?: string;
    verificationLevel?: 'standard' | 'advanced';
    blockchain_timestamp?: string;
  } | null;
}

/** What the certificate modal renders (was defined privately in useAdminData). */
export interface DocumentCertificate {
  id: string;
  status: string;
  documentTitle: string;
  created_at: string;
  hash: string;
  type: 'standard' | 'enhanced';
  verificationLevel?: 'standard' | 'advanced';
  blockchain_timestamp?: string;
}

/**
 * Row → modal view. `type` is coerced: the DB CHECK only allows
 * 'standard' | 'enhanced', but rows written before the column existed
 * (or by a bad writer) must not blow up the modal.
 */
export function mapCertificateRow(row: CertificateRow): DocumentCertificate {
  const payload = row.certificate_data ?? {};
  return {
    id: row.id,
    status: row.status,
    documentTitle: payload.documentTitle ?? '',
    created_at: row.generated_at,
    hash: row.hash_value,
    type: row.type === 'enhanced' ? 'enhanced' : 'standard',
    verificationLevel: payload.verificationLevel,
    blockchain_timestamp: payload.blockchain_timestamp,
  };
}

/** Minimal structural seam so the fetch stays testable with a fake client. */
export interface CertificateSource {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        order(
          column: string,
          opts: { ascending: boolean }
        ): {
          limit(n: number): {
            maybeSingle(): PromiseLike<{
              data: CertificateRow | null;
              error: { message: string } | null;
            }>;
          };
        };
      };
    };
  };
}

/**
 * Fetch the newest certificate for a document via RLS (the caller's own
 * session decides visibility). Returns null when none exists.
 */
export async function fetchDocumentCertificate(
  client: CertificateSource,
  documentId: string
): Promise<DocumentCertificate | null> {
  const { data, error } = await client
    .from('certificates')
    .select('id, status, generated_at, hash_value, type, certificate_data')
    .eq('document_id', documentId)
    .order('generated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Error fetching document certificate:', error.message);
    return null;
  }
  return data ? mapCertificateRow(data) : null;
}
