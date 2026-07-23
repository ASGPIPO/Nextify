/** HTML-escape text so it is safe to inject via dangerouslySetInnerHTML. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Wrap query terms in <mark> for highlight. Operates on the already-escaped
 * string, so injected markup is the only unescaped HTML.
 */
export function highlight(text: string, query: string): { __html: string } {
  const safe = escapeHtml(text);
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeHtml);
  if (terms.length === 0) return { __html: safe };
  const pattern = terms.map(escapeRegExp).sort((a, b) => b.length - a.length).join("|");
  const re = new RegExp(`(${pattern})`, "gi");
  return { __html: safe.replace(re, '<mark class="search-match">$1</mark>') };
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

/**
 * CJK-aware tokenizer: latin/digit runs → lowercased words; CJK runs → rolling bigrams.
 * MiniSearch's default tokenizer treats an unspaced CJK run as ONE token and only does
 * prefix matching, so "入门" can't hit "Nginx快速入门". Bigramming fixes that.
 * Used for both indexing (tokenize) and query segmentation (processTerm) so they match.
 */
export function cjkTokenize(text: string): string[] {
  const out: string[] = [];
  const re = /[A-Za-z0-9]+|[一-鿿㐀-䶿]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const seg = m[0];
    if (/[A-Za-z0-9]/.test(seg)) {
      out.push(seg.toLowerCase());
    } else if (seg.length === 1) {
      out.push(seg);
    } else {
      for (let i = 0; i + 1 < seg.length; i++) out.push(seg.substring(i, i + 2));
    }
  }
  return out;
}

// Ensure combineWith type is explicit for MiniSearch Options.
import type { SearchOptions } from "minisearch";

export const searchOptions = {
  // `title` (article title) is searchable but only the intro doc carries it, so an
  // article-title query matches the article once, not every section. `pageTitle` below is the
  // display label on every doc and is stored-only (NOT searchable) to avoid that flooding.
  fields: ["title", "heading", "body", "tags"],
  storeFields: ["pageTitle", "heading", "slug", "excerpt", "body", "anchor"],
  tokenize: cjkTokenize,
  searchOptions: {
    boost: { title: 3, heading: 2, tags: 2, body: 1 },
    fuzzy: 0.2,
    prefix: true,
    combineWith: "AND" as SearchOptions["combineWith"],
    processTerm: (term: string) => cjkTokenize(term),
  },
};
