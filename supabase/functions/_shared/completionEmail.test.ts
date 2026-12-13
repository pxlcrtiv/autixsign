import { describe, it, expect, vi } from 'vitest';
import { buildCompletionEmails, sendCompletionEmails } from './completionEmail.ts';

// Ticket #21: when the last signature lands, every party — sender included —
// learns the document is complete. These tests pin the notification content
// and the never-throw delivery contract before complete-signature wires it.

const base = {
  title: 'Acme NDA',
  senderEmail: 'sender@example.com',
  parties: [
    { name: 'Alice', email: 'alice@example.com' },
    { name: null, email: 'bob@example.com' },
  ],
};

describe('buildCompletionEmails', () => {
  it('notifies every party plus the sender, exactly once each', () => {
    const emails = buildCompletionEmails(base);
    const recipients = emails.flatMap((e) => e.to);
    expect(recipients).toContain('sender@example.com');
    expect(recipients).toContain('alice@example.com');
    expect(recipients).toContain('bob@example.com');
    expect(new Set(recipients).size).toBe(recipients.length);
  });

  it('carries the document title in subject and body', () => {
    const emails = buildCompletionEmails(base);
    for (const email of emails) {
      expect(email.subject).toContain('Acme NDA');
      expect(email.html).toContain('Acme NDA');
    }
  });

  it('escapes markup in titles and names (inbox injection)', () => {
    const emails = buildCompletionEmails({
      ...base,
      title: '<script>alert(1)</script>NDA',
      parties: [{ name: '<img src=x onerror=alert(1)>', email: 'evil@example.com' }],
    });
    for (const email of emails) {
      expect(email.html).not.toContain('<script>');
      expect(email.html).not.toContain('<img');
      expect(email.html).toContain('&lt;script&gt;');
    }
  });

  it('drops the sender when no email could be resolved', () => {
    const emails = buildCompletionEmails({ ...base, senderEmail: '' });
    const recipients = emails.flatMap((e) => e.to);
    expect(recipients).not.toContain('');
    expect(recipients).toEqual(['alice@example.com', 'bob@example.com']);
  });

  it('returns nothing when there are no parties and no sender', () => {
    expect(buildCompletionEmails({ ...base, senderEmail: '', parties: [] })).toEqual([]);
  });
});

describe('sendCompletionEmails', () => {
  it('sends each email and reports counts', async () => {
    const send = vi.fn().mockResolvedValue({ data: { id: 'm1' }, error: null });
    const emails = buildCompletionEmails(base);
    const result = await sendCompletionEmails({
      emails,
      transport: { emails: { send } },
    });
    expect(send).toHaveBeenCalledTimes(emails.length);
    expect(result.sent).toBe(emails.length);
    expect(result.failed).toBe(0);
  });

  it('counts individual failures without throwing (signing must not break)', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: new Error('boom') })
      .mockResolvedValue({ data: { id: 'ok' }, error: null });
    const emails = buildCompletionEmails(base);
    const result = await sendCompletionEmails({
      emails,
      transport: { emails: { send } },
    });
    expect(result.failed).toBe(1);
    expect(result.sent).toBe(emails.length - 1);
  });

  it('reports everything failed when the transport itself throws', async () => {
    const send = vi.fn().mockRejectedValue(new Error('network down'));
    const emails = buildCompletionEmails(base);
    const result = await sendCompletionEmails({
      emails,
      transport: { emails: { send } },
    });
    expect(result.sent).toBe(0);
    expect(result.failed).toBe(emails.length);
  });
});
