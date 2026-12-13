// Completion notifications (ticket #21): when the last signature lands,
// every party — the sender included — learns the document is complete.
// Extracted from complete-signature so the content and delivery contract
// are testable; delivery never throws (signing must not break on email).
// The Resend transport is injected by the caller — this module has no
// runtime dependencies of its own.

import { escapeHtml } from './html.ts';

export interface CompletionParty {
  name?: string | null;
  email: string;
}

export interface CompletionEmail {
  to: string[];
  subject: string;
  html: string;
}

export interface BuildCompletionEmailsOptions {
  title: string;
  senderEmail: string;
  parties: CompletionParty[];
}

export interface EmailTransport {
  emails: {
    send(msg: {
      from: string;
      to: string[];
      subject: string;
      html: string;
    }): Promise<{ data?: unknown; error?: { message: string } | null }>;
  };
}

// From-address follows the repo's stronger convention (EMAIL_ENV), with a
// safe default — one of several competing copies; unifying every function's
// templates is tracked separately.
function defaultFrom(): string {
  const g = globalThis as {
    Deno?: { env: { get(k: string): string | undefined } };
    process?: { env: Record<string, string | undefined> };
  };
  return (
    g.Deno?.env.get('EMAIL_FROM') ??
    g.process?.env.EMAIL_FROM ??
    'AutoSign <onboarding@resend.dev>'
  );
}

const html = (title: string, greeting: string): string => {
  const safeTitle = escapeHtml(title);
  const safeGreeting = escapeHtml(greeting);
  return `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
    <h1 style="color: #0ea5e9;">Document fully signed</h1>
    <p>Hello ${safeGreeting},</p>
    <p>The document <strong>${safeTitle}</strong> has been signed by all parties and is now complete.</p>
    <p>You can view the completed document and its audit trail from your dashboard.</p>
    <p style="color: #6b7280; font-size: 14px;">— AutoSign</p>
  </div>`;
};

/** One notification per recipient; the sender gets their own copy. */
export function buildCompletionEmails(
  opts: BuildCompletionEmailsOptions
): CompletionEmail[] {
  const targets: CompletionParty[] = [];
  const seen = new Set<string>();

  const push = (party: CompletionParty) => {
    const email = party.email?.trim().toLowerCase();
    if (!email || seen.has(email)) return;
    seen.add(email);
    targets.push({ name: party.name, email: party.email.trim() });
  };

  for (const party of opts.parties) push(party);
  if (opts.senderEmail) push({ name: null, email: opts.senderEmail });

  return targets.map((target) => ({
    to: [target.email],
    subject: `${opts.title} is fully signed`,
    html: html(opts.title, target.name?.trim() || 'there'),
  }));
}

/**
 * Deliver the notifications. Never throws and never aborts on an individual
 * failure — returns counts so the caller can log the outcome.
 */
export async function sendCompletionEmails(opts: {
  emails: CompletionEmail[];
  transport: EmailTransport;
  from?: string;
}): Promise<{ sent: number; failed: number }> {
  const { transport } = opts;

  let sent = 0;
  let failed = 0;

  for (const email of opts.emails) {
    try {
      const { error } = await transport.emails.send({
        from: opts.from ?? defaultFrom(),
        to: email.to,
        subject: email.subject,
        html: email.html,
      });
      if (error) failed += 1;
      else sent += 1;
    } catch {
      failed += 1;
    }
  }

  return { sent, failed };
}
