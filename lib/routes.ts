import type { TaxonomyField } from "./taxonomy.ts";

export const POSTS_PATH = "/posts/";

export function postPath(slug: string): string {
  return `${POSTS_PATH}${slug}/`;
}

export function taxonomyPath(field: TaxonomyField, slug?: string): string {
  return slug === undefined ? `/${field}/` : `/${field}/${encodeURIComponent(slug)}/`;
}

export function archivePagePath(basePath: string, page: number): string {
  return page === 1 ? basePath : `${basePath}page/${page}/`;
}
