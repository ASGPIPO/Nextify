import type { TocItem } from "./toc.ts";

export interface Frontmatter {
  title: string;
  date: string;
  description?: string;
  tags: string[];
  categories: string[];
  isPrivate: boolean;
  isDraft: boolean;
  numbered: boolean;
}

interface PostSlug {
  slug: string;
  slugSegments: string[];
  /** 仓库里的源文件路径（content/posts 下的相对路径），管理端编辑用 */
  path: string;
}

/** Navigation link to the previous/next post. */
export interface PostNav {
  slug: string;
  title: string;
}

interface RenderedArticle {
  modifiedAt?: string;
  words: number;
  hasMath: boolean;
  hasCharts: boolean;
  hasUi: boolean;
  toc: TocItem[];
  html: string;
  prev?: PostNav | null;
  next?: PostNav | null;
}

/** A post as stored in the pre-rendered data module. */
export interface RawPost extends PostSlug, RenderedArticle {
  frontmatter: Frontmatter;
}

export type PostMeta = PostSlug & Frontmatter;
export type Post = PostMeta & RenderedArticle;

/**
 * A post is public if it is neither private nor a draft. Shared by the
 * build-time nav/search filter (scripts/build-content.ts) and the runtime
 * content catalogs.
 */
export function isPublic(fm: Frontmatter): boolean {
  return !fm.isPrivate && !fm.isDraft;
}
