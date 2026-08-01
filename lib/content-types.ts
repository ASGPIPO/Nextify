import type { Frontmatter } from "./frontmatter";
import type { TocItem } from "./toc";

/** Navigation link to the previous/next post. */
export interface PostNav {
  slug: string;
  title: string;
}

/** A post as stored in the pre-rendered data module (posts-data.ts). */
export interface RawPost {
  slug: string;
  slugSegments: string[];
  frontmatter: Frontmatter;
  words: number;
  hasMath: boolean;
  toc: TocItem[];
  html: string;
  prev?: PostNav | null;
  next?: PostNav | null;
}

/**
 * A post is public if it is neither private nor a draft. Shared by the
 * build-time nav/search filter (scripts/build-content.ts) and the runtime
 * listing/lookup filter (lib/content.ts) so the two cannot drift.
 */
export function isPublic(fm: Frontmatter): boolean {
  return !fm.isPrivate && !fm.isDraft;
}
