// Runs under --environment node to prove server/Edge-Function sanitization.
// DOMPurify is a no-op outside a browser/jsdom, so sanitizeInput must NOT
// depend on it for security-critical stripping.
import { describe, it, expect } from 'vitest';
import { sanitizeInput, sanitizeHtml } from '../validation';

describe('sanitizeInput (Node / server path)', () => {
  it('strips <script> tags entirely', () => {
    const out = sanitizeInput('<script>alert(1)</script>hello');
    expect(out).not.toContain('<script>');
    expect(out).not.toContain('alert');
    expect(out).toContain('hello');
  });

  it('neutralizes inline event handlers', () => {
    const out = sanitizeInput('<img src=x onerror=alert(1)>hi');
    expect(out).not.toContain('onerror');
    expect(out).not.toContain('<img');
  });

  it('neutralizes javascript: protocol', () => {
    const out = sanitizeInput('<a href="javascript:alert(1)">x</a>');
    expect(out.toLowerCase()).not.toContain('javascript:');
  });

  it('does not mangle allowed formatting when none present', () => {
    expect(sanitizeInput('Hello World')).toBe('Hello World');
  });
});

describe('sanitizeHtml (Node / server path)', () => {
  it('removes script tags and event handlers', () => {
    const out = sanitizeHtml('<p>ok</p><script>alert(1)</script><img src=x onerror=alert(1)>');
    expect(out).not.toContain('<script>');
    expect(out).not.toContain('onerror');
  });

  it('keeps allowed formatting tags', () => {
    const out = sanitizeHtml('<p>Hello</p><strong>World</strong>');
    expect(out).toContain('<p>');
    expect(out).toContain('<strong>');
  });
});
