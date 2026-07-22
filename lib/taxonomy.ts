export type TaxonomyField = "tags" | "categories";

export interface TaxonomySource {
  date: string;
  tags?: readonly string[];
  categories?: readonly string[];
}

export interface TaxonomyTerm {
  /** Term display title: Capitalizes the first letter, preserving existing casing. */
  name: string;
  /** Safe URL path segment without percent encoding. */
  slug: string;
  count: number;
  /** Date of the most recent post for this term, used for sidebar sorting. */
  latestDate: string;
}

function taxonomyKey(value: string): string {
  return value.trim().normalize("NFC").toLocaleLowerCase("en-US");
}

function taxonomyName(value: string): string {
  const characters = Array.from(value.trim().normalize("NFC"));
  if (characters.length === 0) return "";
  return characters[0].toLocaleUpperCase("en-US") + characters.slice(1).join("");
}

/**
 * Normalizes taxonomy term strings into safe URL paths.
 * Retains Unicode letters, numbers, underscores, and hyphens.
 * Other separators are collapsed into a single hyphen.
 */
export function taxonomySlug(value: string): string {
  return taxonomyKey(value)
    .replace(/[^\p{Letter}\p{Number}_-]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function compareSlug(a: TaxonomyTerm, b: TaxonomyTerm): number {
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/** Aggregates terms case-insensitively, counting unique posts per term. */
export function collectTaxonomyTerms(
  posts: readonly TaxonomySource[],
  field: TaxonomyField,
): TaxonomyTerm[] {
  const terms = new Map<string, TaxonomyTerm>();

  for (const post of posts) {
    const seenInPost = new Set<string>();
    for (const rawValue of post[field] ?? []) {
      const key = taxonomyKey(rawValue);
      const slug = taxonomySlug(rawValue);
      if (!key || !slug || seenInPost.has(key)) continue;
      seenInPost.add(key);

      const existing = terms.get(key);
      if (existing) {
        existing.count += 1;
        if (Date.parse(post.date) > Date.parse(existing.latestDate))
          existing.latestDate = post.date;
      } else {
        terms.set(key, {
          name: taxonomyName(rawValue),
          slug,
          count: 1,
          latestDate: post.date,
        });
      }
    }
  }

  return [...terms.values()];
}

/** Sort by count descending, then by URL ascending. */
export function sortTaxonomyByCount(
  terms: readonly TaxonomyTerm[],
): TaxonomyTerm[] {
  return [...terms].sort((a, b) => b.count - a.count || compareSlug(a, b));
}

/**
 * Term Pages: sort by newest first, then by URL.
 */
export function sortTaxonomyByRecency(
  terms: readonly TaxonomyTerm[],
): TaxonomyTerm[] {
  // Use Date.parse to safely compare mixed ISO date formats.
  const toTime = (s: string): number => {
    const t = Date.parse(s);
    return Number.isNaN(t) ? -Infinity : t;
  };
  return [...terms].sort((a, b) => {
    const ta = toTime(a.latestDate);
    const tb = toTime(b.latestDate);
    if (ta === tb) return compareSlug(a, b);
    return tb - ta; // Newest first (desc)
  });
}

export function findTaxonomyTerm(
  terms: readonly TaxonomyTerm[],
  value: string,
): TaxonomyTerm | undefined {
  const slug = taxonomySlug(value);
  return terms.find((term) => term.slug === slug);
}

export function hasTaxonomyTerm(
  values: readonly string[],
  value: string,
): boolean {
  const slug = taxonomySlug(value);
  return values.some((candidate) => taxonomySlug(candidate) === slug);
}
