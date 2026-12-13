// Mapping from the send UI's placed fields to signature_fields rows
// (issue #46: the UI always sent them; they were silently dropped).

export interface PlacedField {
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'signature' | 'text' | 'date' | 'checkbox';
  required: boolean;
  recipientIndex?: number;
}

export interface SignatureFieldRow {
  signature_request_id: string;
  recipient_id: string;
  field_type: string;
  page_number: number;
  x_position: number;
  y_position: number;
  width: number;
  height: number;
  is_required: boolean;
}

/**
 * Build insert rows for placed fields, keeping only rows whose target
 * recipient exists (a field for a recipient index that was never created
 * would violate the FK rather than poison the whole insert).
 */
export function buildSignatureFieldRows(
  fields: PlacedField[],
  signatureRequestId: string,
  recipientIds: string[]
): SignatureFieldRow[] {
  return fields
    .map((field) => ({
      signature_request_id: signatureRequestId,
      recipient_id: recipientIds[field.recipientIndex ?? 0],
      field_type: field.type ?? 'signature',
      page_number: 1,
      x_position: field.x,
      y_position: field.y,
      width: field.width,
      height: field.height,
      is_required: field.required ?? true,
    }))
    .filter((row): row is SignatureFieldRow => Boolean(row.recipient_id));
}
