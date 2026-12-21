import "server-only";
import { INDEX_BOTTOM_HTML, INDEX_FRONTMATTER, INDEX_MODIFIED_AT, INDEX_TOP_HTML, POSTS } from "../../.content-cache/posts-data.ts";
import { isAdmin } from "./auth.ts";
import { createContentCatalogs } from "./content-catalog.ts";

const { published: publishedContent, preview: previewContent } = createContentCatalogs(POSTS);
export { publishedContent, previewContent };
export { ARTICLE_UI } from "../../.content-cache/posts-data.ts";

export async function getRequestContent() {
  return (await isAdmin()) ? previewContent : publishedContent;
}

const rawFrontmatter: unknown = INDEX_FRONTMATTER;
const frontmatter = rawFrontmatter !== null && typeof rawFrontmatter === "object"
  ? rawFrontmatter as Record<string, unknown>
  : {};

export const homeContent = {
  topHtml: INDEX_TOP_HTML,
  bottomHtml: INDEX_BOTTOM_HTML,
  title: typeof frontmatter.title === "string" ? frontmatter.title : undefined,
  description: typeof frontmatter.description === "string" ? frontmatter.description : undefined,
  modifiedAt: typeof INDEX_MODIFIED_AT === "string" ? INDEX_MODIFIED_AT : undefined,
};
