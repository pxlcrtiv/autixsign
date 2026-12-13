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
  expires_at: string | null;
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
export function mapCertificateRow(
  row: CertificateRow,
  now: Date = new Date()
): DocumentCertificate {
  const payload = row.certificate_data ?? {};
  if (row.type !== null && row.type !== 'standard' && row.type !== 'enhanced') {
    // The CHECK constrains new rows; a bad legacy write should be visible.
    console.warn(`Unexpected certificates.type ${row.type!} on ${row.id} — coerced to standard`);
  }
  // The old edge route flipped status to 'expired' before returning (spec
  // #50: the RLS read must not regress that — the modal renders status).
  const expired =
    row.status === 'valid' &&
    row.expires_at !== null &&
    new Date(row.expires_at) <= now;
  return {
    id: row.id,
    status: expired ? 'expired' : row.status,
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
    .select('id, status, generated_at, expires_at, hash_value, type, certificate_data')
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

/** Structural seam for the batch type fetch (see CertificateSource). */
export interface CertificateTypesSource {
  from(table: string): {
    select(columns: string): {
      in(
        column: string,
        values: string[]
      ): PromiseLike<{
        data: Array<{
          document_id: string | null;
          type: string | null;
          generated_at?: string;
        }> | null;
        error: { message: string } | null;
      }>;
    };
  };
}

/**
 * Certificate flavour per document, for the admin documents list — ONE RLS
 * query instead of N calls to a route that never existed (ticket #50).
 * Completed documents without a certificate simply have no entry.
 */
export async function fetchCertificateTypesForDocuments(
  client: CertificateTypesSource,
  documentIds: string[]
): Promise<Record<string, 'standard' | 'enhanced'>> {
  if (documentIds.length === 0) return {};

  const { data, error } = await client
    .from('certificates')
    .select('document_id, type, generated_at')
    .in('document_id', documentIds);

  if (error) {
    console.error('Error fetching certificate types:', error.message);
    return {};
  }

  // Newest certificate per document wins: PostgREST does not guarantee row
  // order for .in() queries, so sort here and keep the first occurrence.
  const rows = [...(data ?? [])].sort((a, b) =>
    (b.generated_at ?? '').localeCompare(a.generated_at ?? '')
  );
  const types: Record<string, 'standard' | 'enhanced'> = {};
  for (const row of rows) {
    if (row.document_id && !(row.document_id in types)) {
      types[row.document_id] = row.type === 'enhanced' ? 'enhanced' : 'standard';
    }
  }
  return types;
}
