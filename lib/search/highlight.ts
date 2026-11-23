/** HTML-escape text so it is safe to inject via dangerouslySetInnerHTML. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Wrap query terms in <mark> for highlight. Matches are located on the RAW
 * text first; the string is then rebuilt segment by segment — unmatched
 * segments are HTML-escaped as-is, matched segments are escaped and wrapped in
 * <mark> — so injected markup is the only unescaped HTML. Escaping must NOT
 * happen before matching: a query like "amp" would then match inside the
 * "&amp;" entity of "Tom & Jerry" and split it into `Tom &<mark>amp</mark>;`,
 * which renders as the corrupted "Tom &; Jerry".
 */
export function highlight(text: string, query: string): { __html: string } {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (terms.length === 0) return { __html: escapeHtml(text) };
  const pattern = terms.map(escapeRegExp).sort((a, b) => b.length - a.length).join("|");
  const re = new RegExp(pattern, "gi");
  // Terms are non-empty by construction, so every match advances the scan.
  let out = "";
  let last = 0;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    out += escapeHtml(text.slice(last, m.index));
    out += `<mark class="search-match">${escapeHtml(m[0])}</mark>`;
    last = m.index + m[0].length;
  }
  return { __html: out + escapeHtml(text.slice(last)) };
}

/**
 * Extract a window of text around the first matched query term, so the user
 * sees WHY a body hit matched (the term + surrounding context). Returns null
 * if no query term is present in `text`; caller then falls back to `excerpt`.
 */
export function makeSnippet(text: string, query: string, radius = 25): string | null {
  if (!text) return null;
  const terms = query.trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return null;
  const lower = text.toLowerCase();
  let best = -1;
  let bestLen = 0;
  for (const t of terms) {
    const idx = lower.indexOf(t.toLowerCase());
    if (idx !== -1 && (best === -1 || idx < best)) {
      best = idx;
      bestLen = t.length;
    }
  }
  if (best === -1) return null;
  const start = Math.max(0, best - radius);
  const end = Math.min(text.length, best + bestLen + radius);
  return (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
}
