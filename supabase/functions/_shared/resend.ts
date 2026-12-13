import { Resend } from "npm:resend@4.8.0";

// One place that builds the email client (review of the e2e wiring).
//
// Resend's constructor THROWS without a key — verified in the
// resend@4.8.0 source (`if (!key) { … throw 'Missing API key…' }`). Three
// functions constructed one unconditionally: at module scope that killed
// the whole worker (resend-signature-request, send-reminder), in-handler
// it 500'd the entire send. Email is best-effort everywhere else in this
// codebase, so an absent key must yield null — never an exception.

/** Shared skip reason so every guard reports identically. */
export const EMAIL_SKIP_REASON = "RESEND_API_KEY not set — email skipped";

/**
 * The Resend client, or null when RESEND_API_KEY is not configured.
 * Callers MUST handle null by skipping the send visibly (log / audit),
 * never by failing the surrounding request.
 */
export function createResendClient(): Resend | null {
  const key = Deno.env.get("RESEND_API_KEY");
  return key ? new Resend(key) : null;
}
