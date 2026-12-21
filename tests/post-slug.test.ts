import assert from "node:assert/strict";
import test from "node:test";
import { validatePostSlugs } from "../lib/content-build/slugify.ts";
import { fileToSlug, isReservedPostSlug, normalizeContentPostPath, normalizePostPath } from "../lib/frontmatter/slug.ts";

test("fileToSlug keeps normal URLs unchanged", () => {
  assert.equal(fileToSlug("Hello World.md"), "hello-world");
  assert.equal(fileToSlug("JAVA/Concurrency/volatile & synchronized.md"), "java/concurrency/volatile-synchronized");
  assert.equal(fileToSlug("page/2/extra.md"), "page/2/extra");
});

test("validatePostSlugs rejects duplicate slugs across all files and names the conflict", () => {
  assert.throws(
    () => validatePostSlugs([
      { file: "content/posts/Hello World.md", slug: fileToSlug("Hello World.md") },
      { file: "content/posts/hello-world.md", slug: fileToSlug("hello-world.md") },
    ]),
    (error: Error) => {
      assert.match(error.message, /Duplicate slug "hello-world"/);
      assert.match(error.message, /\/posts\/hello-world\//);
      assert.match(error.message, /content\/posts\/Hello World\.md/);
      assert.match(error.message, /content\/posts\/hello-world\.md/);
      return true;
    },
  );
});

test("validatePostSlugs rejects empty slugs", () => {
  assert.throws(
    () => validatePostSlugs([
      { file: "content/posts/!!!.md", slug: fileToSlug("!!!.md") },
    ]),
    /Empty slug from content\/posts\/!!!\.md/,
  );
});

test("validatePostSlugs rejects reserved page/<single-segment> slugs", () => {
  assert.equal(isReservedPostSlug("page/2"), true);
  assert.equal(isReservedPostSlug("page/2/extra"), false);
  assert.throws(
    () => validatePostSlugs([
      { file: "content/posts/page/2.md", slug: fileToSlug("page/2.md") },
    ]),
    (error: Error) => {
      assert.match(error.message, /Reserved slug "page\/2" \(\/posts\/page\/2\/\)/);
      assert.match(error.message, /content\/posts\/page\/2\.md/);
      assert.match(error.message, /\/posts\/page\/\[pageNumber\]/);
      return true;
    },
  );
});

test("validatePostSlugs accepts unique non-reserved slugs including nested page paths", () => {
  assert.doesNotThrow(() => validatePostSlugs([
    { file: "content/posts/hello-world.md", slug: fileToSlug("hello-world.md") },
    { file: "content/posts/page.md", slug: fileToSlug("page.md") },
    { file: "content/posts/page/2/extra.md", slug: fileToSlug("page/2/extra.md") },
  ]));
});

test("admin path validation rejects empty slugs and reserved paths", () => {
  for (const bad of ["!!!", "page/2", "Page/2", "page/hello"]) {
    assert.equal(normalizePostPath(bad), null, bad);
    assert.equal(normalizeContentPostPath(`content/posts/${bad}.md`), null, bad);
  }
});

test("admin path validation accepts normal paths and non-reserved page paths", () => {
  assert.equal(normalizePostPath("hello-world"), "hello-world.md");
  assert.equal(normalizePostPath("page"), "page.md");
  assert.equal(normalizePostPath("page/2/extra"), "page/2/extra.md");
  assert.equal(normalizeContentPostPath("content/posts/page/2/extra.md"), "content/posts/page/2/extra.md");
});
