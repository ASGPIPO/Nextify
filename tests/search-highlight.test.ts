import assert from "node:assert/strict";
import test from "node:test";

import { highlight } from "../lib/search/highlight.ts";

const MARK = 'mark class="search-match"';

test("highlight does not split HTML entities (regression: query hit inside &amp;)", () => {
  // Before the offset-based rewrite, the text was escaped first and the query
  // was matched against the escaped form, so `highlight("Tom & Jerry", "amp")`
  // produced `Tom &<mark>amp</mark>; Jerry` — breaking the entity and rendering
  // as "Tom &; Jerry". The entity must survive untouched when the raw text does
  // not actually contain the query.
  assert.equal(highlight("Tom & Jerry", "amp").__html, "Tom &amp; Jerry");
  assert.equal(highlight("a<b and c>d", "lt").__html, "a&lt;b and c&gt;d");
});

test("highlight keeps entities intact while still matching real query hits", () => {
  assert.equal(
    highlight("Tom & Jerry", "jerry").__html,
    `Tom &amp; <${MARK}>Jerry</mark>`,
  );
});

test("highlight wraps a plain-text match", () => {
  assert.equal(
    highlight("hello world", "hello").__html,
    `<${MARK}>hello</mark> world`,
  );
});

test("highlight is case-insensitive and preserves the original casing", () => {
  assert.equal(
    highlight("Nginx 快速入门", "NGINX").__html,
    `<${MARK}>Nginx</mark> 快速入门`,
  );
});

test("highlight returns the escaped original when nothing matches", () => {
  assert.equal(highlight("hello world", "zzz").__html, "hello world");
  assert.equal(highlight("Tom & Jerry", "").__html, "Tom &amp; Jerry");
  assert.equal(highlight("Tom & Jerry", "   ").__html, "Tom &amp; Jerry");
});

test("highlight wraps every occurrence of a term", () => {
  assert.equal(
    highlight("cat, cat and cat", "cat").__html,
    `<${MARK}>cat</mark>, <${MARK}>cat</mark> and <${MARK}>cat</mark>`,
  );
});

test("highlight treats a multi-term query as OR and prefers the longest term", () => {
  assert.equal(
    highlight("alpha beta", "beta alpha").__html,
    `<${MARK}>alpha</mark> <${MARK}>beta</mark>`,
  );
  // "javascript" must win over the shorter "java" at the same position.
  assert.equal(
    highlight("javascript", "java javascript").__html,
    `<${MARK}>javascript</mark>`,
  );
});

test("highlight escapes both matched and unmatched segments", () => {
  assert.equal(
    highlight("<b>bold</b>", "bold").__html,
    `&lt;b&gt;<${MARK}>bold</mark>&lt;/b&gt;`,
  );
  assert.equal(
    highlight("a<b", "a<b").__html,
    `<${MARK}>a&lt;b</mark>`,
  );
});
