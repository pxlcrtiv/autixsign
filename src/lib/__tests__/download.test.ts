import { describe, it, expect, vi, afterEach } from 'vitest';
import { downloadUrl } from '../download';

describe('downloadUrl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clicks an anchor carrying the href and filename, then unmounts it', () => {
    let clicked: HTMLAnchorElement | null = null;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {
        // the anchor is still mounted when click fires; removal follows
        clicked = document.querySelector('a[download="Contract-signed.pdf"]');
      });

    downloadUrl('https://storage.example/signed-token.pdf', 'Contract-signed.pdf');

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(clicked).not.toBeNull();
    expect(clicked!.getAttribute('href')).toBe('https://storage.example/signed-token.pdf');
    expect(clicked!.getAttribute('download')).toBe('Contract-signed.pdf');
    // temporary: nothing may linger in the document
    expect(document.querySelector('a[download="Contract-signed.pdf"]')).toBeNull();
  });

  it('leaves the document unchanged when the anchor is never clicked', () => {
    const before = document.body.innerHTML;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadUrl('https://x/y.pdf', 'y.pdf');
    expect(document.body.innerHTML).toBe(before);
  });
});
