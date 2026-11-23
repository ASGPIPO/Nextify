import assert from "node:assert/strict";
import test from "node:test";

import {
  extractLandingTerms,
  findFirstLandingMatch,
} from "../lib/search/landing-match.ts";

/* ------------------------------------------------------------------ *
 * extractLandingTerms
 * ------------------------------------------------------------------ */

test("extractLandingTerms splits on whitespace and drops empties", () => {
  // Equal-length terms keep input order (sort is length-desc but stable).
  assert.deepEqual(extractLandingTerms("  hello   world "), ["hello", "world"]);
});

test("extractLandingTerms sorts longest-first", () => {
  assert.deepEqual(extractLandingTerms("b aa ccc"), ["ccc", "aa", "b"]);
});

test("extractLandingTerms de-duplicates case-insensitively, keeping the first casing", () => {
  assert.deepEqual(extractLandingTerms("Nginx nginx NGINX"), ["Nginx"]);
});

test("extractLandingTerms keeps an unspaced CJK run as ONE term (what the user typed)", () => {
  // The search INDEX bigrams CJK for recall, but the landing highlight should
  // look for the literal run "虚拟机" first — matching what the user sees in
  // the result list. Bigram fallback is not the highlight's job.
  assert.deepEqual(extractLandingTerms("虚拟机"), ["虚拟机"]);
  assert.deepEqual(extractLandingTerms("虚拟机 内存"), ["虚拟机", "内存"]);
});

test("extractLandingTerms returns [] for blank queries", () => {
  assert.deepEqual(extractLandingTerms(""), []);
  assert.deepEqual(extractLandingTerms("   "), []);
});

/* ------------------------------------------------------------------ *
 * findFirstLandingMatch
 * ------------------------------------------------------------------ */

test("findFirstLandingMatch finds the FIRST matching node in document order", () => {
  const m = findFirstLandingMatch(["no match here", "uses Beta internally", "later Beta"], ["beta"]);
  assert.equal(m?.nodeIndex, 1);
  assert.equal(m?.offset, "uses Beta internally".toLowerCase().indexOf("beta"));
  assert.equal(m?.length, 4);
});

test("findFirstLandingMatch is case-insensitive and reports the typed term", () => {
  const m = findFirstLandingMatch(["Nginx 快速入门"], ["nginx"]);
  assert.equal(m?.term, "nginx");
  assert.equal(m?.offset, 0);
  assert.equal(m?.length, 5);
});

test("findFirstLandingMatch prefers the LONGEST term on position ties", () => {
  // Both "java" and "javascript" match at offset 0 — the longer must win.
  const m = findFirstLandingMatch(["javascript rocks"], ["javascript", "java"]);
  assert.equal(m?.term, "javascript");
  assert.equal(m?.length, 10);
});

test("findFirstLandingMatch prefers the EARLIEST position across terms", () => {
  // "beta" occurs later than "alpha"; earliest position wins regardless of
  // term order/length.
  const m = findFirstLandingMatch(["alpha beta"], ["beta", "alpha"]);
  assert.equal(m?.term, "alpha");
  assert.equal(m?.offset, 0);
});

test("findFirstLandingMatch tries every term (OR) until one hits", () => {
  const m = findFirstLandingMatch(["nothing", "内存 虚拟"], ["虚拟机", "内存"]);
  assert.equal(m?.nodeIndex, 1);
  assert.equal(m?.term, "内存");
  assert.equal(m?.offset, 0);
});

test("findFirstLandingMatch returns null when no term matches (anchor fallback)", () => {
  assert.equal(findFirstLandingMatch(["abc", "def"], ["zzz"]), null);
});

test("findFirstLandingMatch guards empty inputs", () => {
  assert.equal(findFirstLandingMatch([], ["x"]), null);
  assert.equal(findFirstLandingMatch(["x"], []), null);
  assert.equal(findFirstLandingMatch([], []), null);
});

test("findFirstLandingMatch picks the earliest occurrence WITHIN the winning node", () => {
  const m = findFirstLandingMatch(["cat dog cat"], ["cat"]);
  assert.equal(m?.offset, 0); // first of the two occurrences
});

test("extractLandingTerms + findFirstLandingMatch compose: longest term wins the scan", () => {
  // End-to-end pure pipeline: "java javascript" → longest-first terms → the
  // full word is the reported match, mirroring the in-modal highlight().
  const terms = extractLandingTerms("java javascript");
  const m = findFirstLandingMatch(["some javascript code"], terms);
  assert.equal(m?.term, "javascript");
  assert.equal(m?.offset, "some javascript code".indexOf("javascript"));
});
