import assert from "node:assert/strict";
import test from "node:test";

import { isPublic } from "../lib/content-types.ts";
import type { Frontmatter } from "../lib/content-types.ts";

/** Minimal valid frontmatter; flags overridden per case. */
function fm(overrides: Partial<Frontmatter> = {}): Frontmatter {
  return {
    title: "t",
    date: "2026-01-01",
    tags: [],
    categories: [],
    isPrivate: false,
    isDraft: false,
    numbered: false,
    ...overrides,
  };
}

test("isPublic: neither private nor draft is public", () => {
  assert.equal(isPublic(fm()), true);
});

test("isPublic: private posts are excluded even when not drafts", () => {
  assert.equal(isPublic(fm({ isPrivate: true })), false);
});

test("isPublic: drafts are excluded even when not private", () => {
  assert.equal(isPublic(fm({ isDraft: true })), false);
});

test("isPublic: private draft is excluded (both flags set)", () => {
  assert.equal(isPublic(fm({ isPrivate: true, isDraft: true })), false);
});
