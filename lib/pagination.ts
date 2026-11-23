import { siteConfig } from "../blog.config.ts";

function archivePageCount(postCount: number): number {
  return Math.ceil(postCount / siteConfig.postsPerPage);
}

export function paginateArchive<T>(allPosts: readonly T[], pageNumber?: string) {
  const totalPages = archivePageCount(allPosts.length);
  const currentPage = pageNumber === undefined
    ? 1
    : parseArchivePage(pageNumber, totalPages);
  if (currentPage === null) return null;

  const { postsPerPage } = siteConfig;
  const start = (currentPage - 1) * postsPerPage;
  return { posts: allPosts.slice(start, start + postsPerPage), currentPage, totalPages };
}

export function archivePageParams(postCount: number): { pageNumber: string }[] {
  const totalPages = archivePageCount(postCount);
  const params = [];
  for (let page = 2; page <= totalPages; page++) {
    params.push({ pageNumber: page.toString() });
  }
  return params;
}

/** Parse a paginated archive path; page 1 belongs at the archive root. */
export function parseArchivePage(value: string, totalPages: number): number | null {
  if (!/^[1-9]\d*$/.test(value)) return null;
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 2 && page <= totalPages
    ? page
    : null;
}
