/**
 * Extract the display terms to look for after landing from a search result:
 * whitespace-split, case-insensitively de-duplicated (first casing wins),
 * sorted longest-first so scanning prefers the most specific term
 * ("词优先取长的"). A CJK run typed without spaces stays ONE term — e.g.
 * "虚拟机" is searched literally first, which is what the user typed.
 */
export function extractLandingTerms(query: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const raw of query.trim().split(/\s+/)) {
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(raw);
  }
  terms.sort((a, b) => b.length - a.length);
  return terms;
}

/** Where a landing term matched, in the vocabulary of the DOM walker. */
export interface LandingTextMatch {
  /** Index of the matching text node, in document order. */
  nodeIndex: number;
  /** The term that matched (casing as typed; text keeps its own casing). */
  term: string;
  /** Character offset of the match inside that text node. */
  offset: number;
  /** Match length in characters (=== term.length). */
  length: number;
}

/**
 * Find the first text node (in document order) containing any term,
 * case-insensitively ("多词都试"). Within the winning node the earliest
 * position wins; on position ties the longest term wins. Returns null when
 * nothing matches — the caller then keeps the anchor-scroll position as the
 * fallback (回退语义).
 */
export function findFirstLandingMatch(
  texts: string[],
  terms: string[],
): LandingTextMatch | null {
  if (terms.length === 0) return null;
  const lowerTerms = terms.map((t) => [t, t.toLowerCase()] as const);
  for (let i = 0; i < texts.length; i++) {
    const lower = texts[i].toLowerCase();
    let best = -1;
    let bestLen = 0;
    let bestTerm = "";
    for (const [term, lowerTerm] of lowerTerms) {
      const idx = lower.indexOf(lowerTerm);
      if (idx === -1) continue;
      if (best === -1 || idx < best || (idx === best && term.length > bestLen)) {
        best = idx;
        bestLen = term.length;
        bestTerm = term;
      }
    }
    if (best !== -1) {
      return { nodeIndex: i, term: bestTerm, offset: best, length: bestLen };
    }
  }
  return null;
}
