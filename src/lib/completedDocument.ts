// Response contract of the `completed-document` edge function (issue
// #46 item 4), mapped to the outcome the UI buttons act on.
//
// The function answers with exactly one of three shapes:
//   { success: true,  signedUrl }   — a minted URL (7-day TTL)
//   { success: true,  assembled: false } — no completed request / not assembled yet
//   { error } (non-2xx)            — auth, permission, or upstream failure;
//     functions-js turns that into an error whose .context carries the body

export type CompletedDocumentOutcome =
  | { kind: 'download'; url: string }
  | { kind: 'not-ready' }
  | { kind: 'error'; message: string };

/** Untrusted wire payload — parsed defensively, never assumed shape. */
type WireResponse = Record<string, unknown>;

/**
 * functions-js returns (never throws) {data, error}: a non-2xx arrives as
 * an error whose `.context` still holds the unparsed Response, so the
 * server's own `{error}` message is recoverable from it.
 */
export interface CompletedDocumentError {
  message: string;
  context?: Response;
}

const UNEXPECTED = 'Unexpected response from the server';

async function readServerErrorDetail(error: CompletedDocumentError): Promise<string> {
  const ctx = error.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = (await ctx.json()) as Record<string, unknown>;
      if (typeof body.error === 'string' && body.error.length > 0) {
        return body.error;
      }
    } catch {
      // body already consumed or not JSON — fall through to the message
    }
  }
  return error.message;
}

export async function interpretCompletedDocumentResponse(
  data: WireResponse | null,
  error: CompletedDocumentError | null
): Promise<CompletedDocumentOutcome> {
  if (error) return { kind: 'error', message: await readServerErrorDetail(error) };

  if (data && typeof data === 'object') {
    if (typeof data.signedUrl === 'string' && data.signedUrl.length > 0) {
      return { kind: 'download', url: data.signedUrl };
    }
    if (data.assembled === false) {
      return { kind: 'not-ready' };
    }
  }

  return { kind: 'error', message: UNEXPECTED };
}
