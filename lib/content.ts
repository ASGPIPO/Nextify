import { POSTS, INDEX_TOP_HTML, INDEX_BOTTOM_HTML, INDEX_FRONTMATTER, type RawPost } from "../.content-cache/posts-data";
import { type Frontmatter } from "./frontmatter";
import { type TocItem } from "./toc";
import {
  collectTaxonomyTerms,
  type TaxonomyTerm,
} from "./taxonomy";

/**
 * Content access layer (runtime).
 *
 * Posts are pre-rendered at build time. Runtime layer only serves data and pre-rendered HTML without file system or heavy parsers.
 *
 * Private posts are filtered out by default unless includePrivate=true.
 */

export interface PostMeta extends Frontmatter {
  /** Full slug with slashes */
  slug: string;
  /** Slug split by levels for catch-all route params */
  slugSegments: string[];
}

export interface Post extends PostMeta {
  words: number;
  hasMath: boolean;
  toc: TocItem[];
  /** Pre-rendered HTML from build time */
  html: string;
}

function toPostMeta(p: RawPost): PostMeta {
  return { ...p.frontmatter, slug: p.slug, slugSegments: p.slugSegments };
}

// Sort by date desc once on module load. Treat NaN as 0 to avoid silent sorting bugs.
const toTime = (s: string): number => {
  const t = new Date(s).getTime();
  return Number.isNaN(t) ? 0 : t;
};
const SORTED_POSTS: PostMeta[] = POSTS.map(toPostMeta).sort(
  (a, b) => toTime(b.date) - toTime(a.date),
);

const POST_MAP = new Map<string, RawPost>(
  POSTS.map((p) => [p.slug, p])
);

export function getAllPosts(
  includePrivate: boolean = false,
): PostMeta[] {
  return includePrivate
    ? SORTED_POSTS
    : SORTED_POSTS.filter((p) => !p.isPrivate);
}

export function getPostBySlug(
  slugSegments: string[],
  includePrivate: boolean = false,
): Post | null {
  const target = slugSegments.join("/").toLowerCase();
  const found = POST_MAP.get(target);
  if (!found) return null;
  if (!includePrivate && found.frontmatter.isPrivate) return null;
  return {
    ...found.frontmatter,
    slug: found.slug,
    slugSegments: found.slugSegments,
    words: found.words,
    hasMath: found.hasMath,
    toc: found.toc,
    html: found.html,
  };
}

/**
 * Get neighbors by date. Latest is 0: prev is idx+1, next is idx-1.
 */
export function getAdjacentPosts(
  slugSegments: string[],
  includePrivate: boolean = false,
): { prev: PostMeta | null; next: PostMeta | null } {
  const posts = getAllPosts(includePrivate);
  const slug = slugSegments.join("/").toLowerCase();
  const idx = posts.findIndex((p) => p.slug === slug);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx < posts.length - 1 ? posts[idx + 1] : null,
    next: idx > 0 ? posts[idx - 1] : null,
  };
}

export function getTags(
  includePrivate: boolean = false,
): TaxonomyTerm[] {
  const posts = getAllPosts(includePrivate);
  return collectTaxonomyTerms(posts, "tags");
}

export function getCategories(
  includePrivate: boolean = false,
): TaxonomyTerm[] {
  const posts = getAllPosts(includePrivate);
  return collectTaxonomyTerms(posts, "categories");
}

/** Pre-rendered HTML for _index.md */
export function getIndexHtmls(): { top: string; bottom: string } {
  return { top: INDEX_TOP_HTML, bottom: INDEX_BOTTOM_HTML };
}

export interface IndexFrontmatter {
  title: string;
  description: string;
}

export function getIndexFrontmatter(): IndexFrontmatter {
  return INDEX_FRONTMATTER as unknown as IndexFrontmatter;
}
