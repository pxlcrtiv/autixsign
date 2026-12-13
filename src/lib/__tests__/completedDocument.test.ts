import { describe, it, expect } from 'vitest';
import { interpretCompletedDocumentResponse } from '../completedDocument';

// Issue #46 item 4: both the Dashboard ("Signed copy") and the admin
// DocumentsTab ("Rebuild") buttons share one response contract from the
// completed-document edge function. The mapping from wire shape to UI
// outcome is the testable seam; the handlers only act on the outcome.
//
// functions-js RETURNS (never throws) {data, error}: non-2xx arrives as an
// error whose .context holds the unparsed Response — the server's own
// {error} message must be recovered from it, or every 403/404/429/502
// surfaces as the generic "Edge Function returned a non-2xx status code".

const httpError = (status: number, body: unknown) => ({
  message: 'Edge Function returned a non-2xx status code',
  context: new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  }),
});

describe('interpretCompletedDocumentResponse', () => {
  it('maps a signed URL to a download', async () => {
    await expect(
      interpretCompletedDocumentResponse(
        { success: true, signedUrl: 'https://x/signed' },
        null
      )
    ).resolves.toEqual({ kind: 'download', url: 'https://x/signed' });
  });

  it('maps assembled:false to not-ready (nothing to download yet)', async () => {
    await expect(
      interpretCompletedDocumentResponse({ success: true, assembled: false }, null)
    ).resolves.toEqual({ kind: 'not-ready' });
  });

  it("recovers the server's own error message from the response context", async () => {
    await expect(
      interpretCompletedDocumentResponse(null, httpError(404, { error: 'No completed request for this document' }))
    ).resolves.toEqual({ kind: 'error', message: 'No completed request for this document' });

    await expect(
      interpretCompletedDocumentResponse(null, httpError(403, { error: 'Not authorized' }))
    ).resolves.toEqual({ kind: 'error', message: 'Not authorized' });
  });

  it('falls back to the error message when the body carries no message', async () => {
    await expect(
      interpretCompletedDocumentResponse(null, httpError(502, { oops: true }))
    ).resolves.toEqual({
      kind: 'error',
      message: 'Edge Function returned a non-2xx status code',
    });
  });

  it('handles transport errors with no response context', async () => {
    await expect(
      interpretCompletedDocumentResponse(null, { message: 'network down' })
    ).resolves.toEqual({ kind: 'error', message: 'network down' });
  });

  it('rejects an unexpected shape instead of guessing', async () => {
    await expect(
      interpretCompletedDocumentResponse({ foo: 1 }, null)
    ).resolves.toEqual({
      kind: 'error',
      message: 'Unexpected response from the server',
    });
    await expect(interpretCompletedDocumentResponse(null, null)).resolves.toEqual({
      kind: 'error',
      message: 'Unexpected response from the server',
    });
  });
});
