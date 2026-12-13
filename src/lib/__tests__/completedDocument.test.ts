import { describe, it, expect } from 'vitest';
import { interpretCompletedDocumentResponse } from '../completedDocument';

// Issue #46 item 4: both the Dashboard ("Signed copy") and the admin
// DocumentsTab ("Rebuild") buttons share one response contract from the
// completed-document edge function. The mapping from wire shape to UI
// outcome is the testable seam; the handlers only act on the outcome.

describe('interpretCompletedDocumentResponse', () => {
  it('maps a signed URL to a download', () => {
    expect(
      interpretCompletedDocumentResponse(
        { success: true, signedUrl: 'https://x/signed' },
        null
      )
    ).toEqual({ kind: 'download', url: 'https://x/signed' });
  });

  it('maps assembled:false to not-ready (nothing to download yet)', () => {
    expect(
      interpretCompletedDocumentResponse({ success: true, assembled: false }, null)
    ).toEqual({ kind: 'not-ready' });
  });

  it('prefers the transport error when both are present', () => {
    expect(
      interpretCompletedDocumentResponse(null, { message: 'network down' })
    ).toEqual({ kind: 'error', message: 'network down' });
  });

  it('maps a function-level error payload to an error with its message', () => {
    expect(
      interpretCompletedDocumentResponse(
        { error: 'No completed request for this document' },
        null
      )
    ).toEqual({ kind: 'error', message: 'No completed request for this document' });
  });

  it('rejects an unexpected shape instead of guessing', () => {
    expect(interpretCompletedDocumentResponse({ foo: 1 }, null)).toEqual({
      kind: 'error',
      message: 'Unexpected response from the server',
    });
    expect(interpretCompletedDocumentResponse(null, null)).toEqual({
      kind: 'error',
      message: 'Unexpected response from the server',
    });
  });
});
