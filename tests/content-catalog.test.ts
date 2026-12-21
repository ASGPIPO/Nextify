import assert from "node:assert/strict";
import test from "node:test";
import { createContentCatalogs } from "../lib/server/content-catalog.ts";
import type { Frontmatter, RawPost } from "../lib/content-types.ts";

function post(slug: string, overrides: Partial<Frontmatter> = {}): RawPost {
  return {
    slug,
    slugSegments: [slug],
    path: `content/posts/${slug}.md`,
    frontmatter: {
      title: slug,
      date: "2026-01-01",
      tags: ["Shared", "shared"],
      categories: ["Notes"],
      isPrivate: false,
      isDraft: false,
      numbered: false,
      ...overrides,
    },
    words: 1,
    hasMath: false,
    hasCharts: false,
    hasUi: false,
    toc: [],
    html: "<p>Example</p>",
  };
}

test("public visibility applies to article lookup, archives, and taxonomy counts", () => {
  const { published, preview } = createContentCatalogs([
    post("public"), post("draft", { isDraft: true }), post("private", { isPrivate: true }),
  ]);

  assert.deepEqual(published.posts.map(({ slug }) => slug), ["public"]);
  assert.equal(published.getPost(["DRAFT"]), null);
  assert.equal(published.getPost(["PRIVATE"]), null);
  assert.equal(published.getPost(["PUBLIC"])?.title, "public");
  assert.equal(published.terms.tags[0].count, 1);
  assert.equal(published.terms.categories[0].count, 1);
  assert.deepEqual(published.postsForTerm("tags", "SHARED").map(({ slug }) => slug), ["public"]);

  assert.equal(preview.getPost(["draft"])?.title, "draft");
  assert.equal(preview.getPost(["private"])?.title, "private");
  assert.equal(preview.terms.tags[0].count, 3);
  assert.equal(preview.postsForTerm("categories", "notes").length, 3);
});
