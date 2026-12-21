import type { TaxonomyField } from "./taxonomy.ts";

export const POSTS_PATH = "/posts/";

export function normalizeBasePath(raw = process.env.NEXT_PUBLIC_BASE_PATH ?? ""): string {
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}` : "";
}

export const BASE_PATH = normalizeBasePath();

export function withBasePath(path: string): string {
  if (!BASE_PATH || !path.startsWith("/") || path.startsWith("//")) return path;
  if (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`)) return path;
  return `${BASE_PATH}${path}`;
}

export function postPath(slug: string): string {
  return `${POSTS_PATH}${slug}/`;
}

export function taxonomyPath(field: TaxonomyField, slug?: string): string {
  return slug === undefined ? `/${field}/` : `/${field}/${encodeURIComponent(slug)}/`;
}

export function archivePagePath(basePath: string, page: number): string {
  return page === 1 ? basePath : `${basePath}page/${page}/`;
}
