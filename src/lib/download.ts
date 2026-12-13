/**
 * Trigger a browser download for a (usually signed-URL) resource via a
 * temporary anchor. Mounts, clicks, removes — the pattern that existed
 * three times across the hooks (standard review of #46 item 4 collapsed
 * it here).
 */
export function downloadUrl(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
