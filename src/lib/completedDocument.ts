// Response contract of the `completed-document` edge function (issue
// #46 item 4), mapped to the outcome the UI buttons act on.
//
// The function answers with exactly one of three shapes:
//   { success: true,  signedUrl }   — a minted URL (7-day TTL)
//   { success: true,  assembled: false } — no completed request / not assembled yet
//   { error }                      — auth, permission, or upstream failure

export type CompletedDocumentOutcome =
  | { kind: 'download'; url: string }
  | { kind: 'not-ready' }
  | { kind: 'error'; message: string };

/** Untrusted wire payload — parsed defensively, never assumed shape. */
type WireResponse = Record<string, unknown>;

const UNEXPECTED = 'Unexpected response from the server';

export function interpretCompletedDocumentResponse(
  data: WireResponse | null,
  error: { message: string } | null
): CompletedDocumentOutcome {
  if (error) return { kind: 'error', message: error.message };

  if (data && typeof data === 'object') {
    if (typeof data.signedUrl === 'string' && data.signedUrl.length > 0) {
      return { kind: 'download', url: data.signedUrl };
    }
    if (data.assembled === false) {
      return { kind: 'not-ready' };
    }
    if (typeof data.error === 'string' && data.error.length > 0) {
      return { kind: 'error', message: data.error };
    }
  }

  return { kind: 'error', message: UNEXPECTED };
}
