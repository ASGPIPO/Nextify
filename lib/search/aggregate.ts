import { makeSnippet } from "./highlight.ts";
import { cjkTokenize } from "./index-options.ts";

/** A raw per-section MiniSearch hit (stored fields + runtime score/terms). */
export interface SearchHit {
  slug: string;
  pageTitle: string;
  heading?: string;
  excerpt: string;
  body?: string;
  anchor?: string;
  score?: number;
  /** Query terms this section matched (MiniSearch's `result.terms`). */
  terms?: string[];
}

/** One hit section inside an article, ready to render as a sub-row. */
export interface SectionMatch {
  anchor: string;
  heading: string;
  excerpt: string;
  body: string;
  score: number;
  terms: string[];
}

/** An article with all its hit sections merged together. */
export interface ArticleMatch {
  slug: string;
  pageTitle: string;
  /** Merged (summed) score across the article's hit sections. */
  score: number;
  /** Hit sections, best first. */
  sections: SectionMatch[];
  /** Union of matched query terms across all hit sections. */
  matchedTerms: string[];
}

export interface SearchAggregation {
  /** "and" = every listed article covers all query tokens (union across sections). */
  mode: "and" | "or";
  /** Articles, merged score first (slug as deterministic tie-breaker). */
  articles: ArticleMatch[];
  /** Number of hit sections across the listed articles. */
  totalHits: number;
  totalArticles: number;
}

/** Fewer covered articles than this → widen to OR (partial matches), as before. */
export const SEARCH_AND_FALLBACK_THRESHOLD = 3;

function sectionMatch(hit: SearchHit): SectionMatch {
  return {
    anchor: hit.anchor ?? "",
    heading: hit.heading ?? "",
    excerpt: hit.excerpt ?? "",
    body: hit.body ?? "",
    score: hit.score ?? 0,
    terms: hit.terms ?? [],
  };
}

/** Compare sections: score desc, then anchor asc (stable across renders). */
function compareSections(a: SectionMatch, b: SectionMatch): number {
  if (b.score !== a.score) return b.score - a.score;
  return a.anchor < b.anchor ? -1 : a.anchor > b.anchor ? 1 : 0;
}

/**
 * A hit section can render as a sub-row only when it has something to show:
 * a heading, a stored excerpt, or a query-term snippet in its body — exactly
 * the disjunction the modal renders (`heading ? … : null` +
 * `makeSnippet(body, query) ?? excerpt`).
 *
 * Regression (user report, query "lock"): an article's INTRO document
 * (anchor "", heading "") carries only the searchable title/tags fields; when
 * it matches via tags its body/excerpt are empty and it used to slip through
 * aggregation as a content-less SectionMatch, rendering as a completely
 * EMPTY `<a class="search-result">` row under the article's own title row.
 * Such hits still count towards the article's score and term coverage — they
 * just must not be listed as display sections.
 */
function hasRenderableContent(section: SectionMatch, query: string): boolean {
  return (
    section.heading !== "" ||
    section.excerpt !== "" ||
    makeSnippet(section.body, query) !== null
  );
}

/** Compare articles: merged score desc, then slug asc (stable across renders). */
function compareArticles(a: ArticleMatch, b: ArticleMatch): number {
  if (b.score !== a.score) return b.score - a.score;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/**
 * Group per-section hits (as returned by a single OR-combined MiniSearch search —
 * OR results are a superset of AND results with identical per-doc scoring) into
 * articles, then keep the precise set: articles whose sections jointly cover every
 * query token. If that set is too sparse (< `options.andThreshold` articles), fall
 * back to listing all partially-matching articles (OR semantics), like before.
 *
 * Hit sections that cannot render any content (empty heading + excerpt + no
 * query-term snippet — e.g. a tags-only intro-doc hit) are dropped from the
 * display list but still contribute to the article's score and term coverage.
 */
export function aggregateSearchResults(
  hits: SearchHit[],
  query: string,
  options: { andThreshold?: number } = {},
): SearchAggregation {
  const threshold = options.andThreshold ?? SEARCH_AND_FALLBACK_THRESHOLD;
  const queryTokens = new Set(cjkTokenize(query));

  // Group by slug (one MiniSearch doc per section, so each hit is one section).
  const groups = new Map<
    string,
    { slug: string; pageTitle: string; score: number; sections: SectionMatch[]; terms: Set<string> }
  >();
  for (const hit of hits) {
    let g = groups.get(hit.slug);
    if (!g) {
      g = { slug: hit.slug, pageTitle: hit.pageTitle, score: 0, sections: [], terms: new Set() };
      groups.set(hit.slug, g);
    }
    g.score += hit.score ?? 0;
    g.sections.push(sectionMatch(hit));
    for (const t of hit.terms ?? []) g.terms.add(t);
  }

  const all: ArticleMatch[] = [...groups.values()].map((g) => ({
    slug: g.slug,
    pageTitle: g.pageTitle,
    score: g.score,
    // Score/coverage above already bank EVERY hit (incl. tags-only intro
    // docs); only the display list drops rows that would render empty, so
    // totalHits counts what the user actually sees as match rows.
    sections: g.sections
      .filter((s) => hasRenderableContent(s, query))
      .sort(compareSections),
    matchedTerms: [...g.terms].sort(),
  }));
  all.sort(compareArticles);

  // Article-level AND: the union of matched terms across the article's sections
  // must cover every query token. A section-level AND hit trivially satisfies this.
  const covered = queryTokens.size === 0
    ? all
    : all.filter((a) => {
        for (const token of queryTokens) {
          if (!a.matchedTerms.includes(token)) return false;
        }
        return true;
      });

  // When every hit already covers all tokens, widening to OR would return the same
  // set — keep the precise mode. Otherwise fall back to OR only when covered is sparse.
  const useAnd = covered.length >= threshold || covered.length === all.length;
  const articles = useAnd ? covered : all;
  return {
    mode: useAnd ? "and" : "or",
    articles,
    totalHits: articles.reduce((n, a) => n + a.sections.length, 0),
    totalArticles: articles.length,
  };
}
