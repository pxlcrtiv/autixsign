// Escape user-controlled text before it lands in an HTML email body.
// Titles, recipient names, and messages are attacker-influenced (any sender
// names a document; any recipient sets their own name) — raw interpolation
// would inject markup into every party's inbox.

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
