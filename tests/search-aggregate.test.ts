import assert from "node:assert/strict";
import test from "node:test";
import MiniSearch from "minisearch";

import {
  aggregateSearchResults,
  type SearchHit,
} from "../lib/search/aggregate.ts";
import { searchOptions } from "../lib/search/index-options.ts";

function hit(over: Partial<SearchHit> & { slug: string }): SearchHit {
  return {
    pageTitle: `Post ${over.slug.toUpperCase()}`,
    heading: over.heading ?? "",
    excerpt: "",
    body: "",
    anchor: over.anchor ?? "",
    score: 1,
    terms: [],
    ...over,
  };
}

test("aggregation groups sections per article and merges scores", () => {
  // headings matter: content-less hits are dropped from the display list
  // (see the tags-only intro regression tests below), so fixtures that should
  // COUNT as sections carry a renderable heading like production docs do.
  const agg = aggregateSearchResults(
    [
      hit({ slug: "a", heading: "x-h", anchor: "x", score: 2, terms: ["nginx"] }),
      hit({ slug: "a", heading: "y-h", anchor: "y", score: 3, terms: ["docker"] }),
      hit({ slug: "b", heading: "intro-h", anchor: "", score: 10, terms: ["nginx", "docker"] }),
    ],
    "nginx docker",
  );
  assert.equal(agg.totalArticles, 2);
  assert.equal(agg.totalHits, 3);
  const a = agg.articles.find(x => x.slug === "a")!;
  assert.equal(a.score, 5);
  assert.equal(a.sections.length, 2);
  // sections sorted best-first
  assert.equal(a.sections[0].anchor, "y");
  assert.deepEqual([...a.matchedTerms].sort(), ["docker", "nginx"]);
});

test("cross-section AND: an article whose sections jointly cover all query tokens counts as a hit", () => {
  // 3 covered articles → precise AND mode is kept.
  const hits: SearchHit[] = [
    // article a: 'nginx' in one section, 'docker' in another — no single section has both
    hit({ slug: "a", anchor: "x", terms: ["nginx"] }),
    hit({ slug: "a", anchor: "y", terms: ["docker"] }),
    // article b & c: fully covered in a single section each
    hit({ slug: "b", terms: ["nginx", "docker"] }),
    hit({ slug: "c", terms: ["nginx", "docker"] }),
    // article d: partial match only — must be EXCLUDED in AND mode
    hit({ slug: "d", terms: ["nginx"] }),
  ];
  const agg = aggregateSearchResults(hits, "nginx docker");
  assert.equal(agg.mode, "and");
  assert.deepEqual(
    agg.articles.map(x => x.slug).sort(),
    ["a", "b", "c"],
  );
});

test("sparse AND falls back to OR semantics (partial matches listed)", () => {
  // Only one covered article → below threshold → widen to all partial matches.
  const agg = aggregateSearchResults(
    [
      hit({ slug: "a", anchor: "x", terms: ["nginx"] }),
      hit({ slug: "a", anchor: "y", terms: ["docker"] }),
      hit({ slug: "d", terms: ["nginx"] }),
    ],
    "nginx docker",
  );
  assert.equal(agg.mode, "or");
  // the partial article d is now included
  assert.deepEqual(
    agg.articles.map(x => x.slug).sort(),
    ["a", "d"],
  );
});

test("aggregation ordering is stable: merged score desc, then slug asc", () => {
  const agg = aggregateSearchResults(
    [
      hit({ slug: "z", heading: "h", score: 5 }),
      hit({ slug: "b", heading: "h", score: 9 }),
      hit({ slug: "a", heading: "h", score: 9 }),
      hit({ slug: "a", heading: "h2", anchor: "s2", score: 4 }), // merges into 'a' → 13
    ],
    "nginx",
  );
  assert.deepEqual(
    agg.articles.map(x => x.slug),
    ["a", "b", "z"],
  );
  assert.deepEqual(
    agg.articles[0].sections.map(s => s.anchor),
    ["", "s2"], // 9 before 4
  );
});

test("single-token queries are always covered (AND == OR for one token)", () => {
  const agg = aggregateSearchResults(
    [hit({ slug: "a", terms: ["nginx"] })],
    "nginx",
  );
  assert.equal(agg.mode, "and");
  assert.equal(agg.totalArticles, 1);
});

test("empty hits aggregate to an empty result", () => {
  const agg = aggregateSearchResults([], "nginx docker");
  assert.equal(agg.articles.length, 0);
  assert.equal(agg.totalArticles, 0);
  assert.equal(agg.totalHits, 0);
});

test("a lone partially-matching article is NOT covered on its own", () => {
  const agg = aggregateSearchResults(
    [hit({ slug: "a", terms: ["nginx"] }), hit({ slug: "b", terms: ["nginx"] })],
    "nginx docker",
    { andThreshold: 1 },
  );
  // with threshold 1, no article covers both tokens → still falls back to OR
  assert.equal(agg.mode, "or");
  assert.equal(agg.articles.length, 2);
});

test("coverage is computed on query tokens from cjkTokenize (expanded subwords all required)", () => {
  // 'CompletableFuture' expands to 3 tokens; an article matching only some of
  // them is a partial match, one matching all (across sections) is covered.
  const agg = aggregateSearchResults(
    [
      hit({ slug: "full", terms: ["completablefuture", "completable", "future"] }),
      hit({ slug: "partial", terms: ["future"] }),
    ],
    "CompletableFuture",
    { andThreshold: 1 },
  );
  assert.equal(agg.mode, "and");
  assert.deepEqual(agg.articles.map(x => x.slug), ["full"]);
});

/* ------------------------------------------------------------------ */
/* Integration against a real MiniSearch index (same options as prod)  */
/* ------------------------------------------------------------------ */

function sectionDoc(
  id: string,
  slug: string,
  heading: string,
  anchor: string,
  body: string,
): Record<string, string> {
  return {
    id,
    slug,
    anchor,
    title: "",
    pageTitle: `Post ${slug.toUpperCase()}`,
    heading,
    excerpt: body.slice(0, 20),
    body,
    tags: "",
  };
}

test("MiniSearch integration: cross-section AND recall that section-level AND misses", () => {
  const idx = new MiniSearch(searchOptions);
  idx.addAll([
    sectionDoc("a", "a", "", "", "nginx config basics"),
    sectionDoc("a#deploy", "a", "Deploy", "deploy", "docker compose up"),
    sectionDoc("b", "b", "", "", "nginx and docker together in one section"),
    sectionDoc("c", "c", "", "", "nginx docker cheat sheet"),
  ]);

  // Section-level AND cannot see article 'a' (keywords live in different sections)…
  const andOnly = idx.search("nginx docker", { combineWith: "AND" });
  assert.ok(!andOnly.some(r => r.slug === "a"), "precondition: section-level AND misses the cross-section article");

  // …but the OR pass + article-level coverage aggregation includes it.
  const raw = idx.search("nginx docker", { combineWith: "OR" });
  const agg = aggregateSearchResults(raw as unknown as SearchHit[], "nginx docker");
  assert.equal(agg.mode, "and"); // 3 covered articles ≥ threshold
  assert.deepEqual(
    agg.articles.map(x => x.slug).sort(),
    ["a", "b", "c"],
  );
  const a = agg.articles.find(x => x.slug === "a")!;
  assert.deepEqual([...a.matchedTerms].sort(), ["docker", "nginx"]);
});

test("MiniSearch integration: C++ and C# return disjoint document sets", () => {
  const idx = new MiniSearch(searchOptions);
  idx.addAll([
    sectionDoc("cpp", "cpp-post", "", "", "C++ memory model and RAII"),
    sectionDoc("csharp", "csharp-post", "", "", "C# async await internals"),
  ]);
  const cppSlugs = new Set(idx.search("C++").map(r => r.slug));
  const csharpSlugs = new Set(idx.search("C#").map(r => r.slug));
  assert.deepEqual([...cppSlugs], ["cpp-post"]);
  assert.deepEqual([...csharpSlugs], ["csharp-post"]);
  // and querying the literal 'cpp' also hits the C++ doc (normalized term)
  assert.ok(new Set(idx.search("cpp").map(r => r.slug)).has("cpp-post"));
});

test("MiniSearch integration: camelCase subword alone retrieves the containing document", () => {
  const idx = new MiniSearch(searchOptions);
  idx.addAll([
    sectionDoc("j", "java-post", "", "", "CompletableFuture chains for async pipelines"),
    sectionDoc("o", "other-post", "", "", "unrelated prose about gardening"),
  ]);
  const bySub = new Set(idx.search("future").map(r => r.slug));
  assert.ok(bySub.has("java-post"));
  assert.ok(!bySub.has("other-post"));
  // the full lowercase form matches too
  assert.ok(new Set(idx.search("completablefuture").map(r => r.slug)).has("java-post"));
});

/* ------------------------------------------------------------------ *
 * Regression: content-less section rows (user report, query "lock").
 *
 * An article's intro document (anchor "", heading "") carries only the
 * searchable title/tags fields. When it matches via tags its body/excerpt are
 * empty; before the renderable-content filter it aggregated into a
 * SectionMatch that rendered as a completely EMPTY <a class="search-result">
 * row under the article's own title row.
 * ------------------------------------------------------------------ */

test("tags-only intro hit (empty heading/excerpt/body) is dropped from the display list", () => {
  // Exactly the production shape for query "lock" on le-guan-suo-bei-guan-suo:
  // intro doc matched via the tags field only — no renderable content.
  const agg = aggregateSearchResults(
    [
      hit({ slug: "locks", heading: "", anchor: "", excerpt: "", body: "", terms: ["lock"], score: 8.4 }),
      hit({ slug: "locks", heading: "实现方式", anchor: "实现方式", excerpt: "", body: "ReentrantLock in java.util.concurrent.locks", terms: ["lock", "locks"], score: 9.4 }),
    ],
    "lock",
  );
  const a = agg.articles.find(x => x.slug === "locks")!;
  // Only the renderable section is listed…
  assert.equal(a.sections.length, 1);
  assert.equal(a.sections[0].anchor, "实现方式");
  // …but the tags-only hit still banked score and term coverage for the article.
  assert.equal(a.score, 8.4 + 9.4);
  assert.ok(a.matchedTerms.includes("lock"));
  assert.equal(agg.totalHits, 1); // count matches what the user sees
});

test("an intro hit WITH a query-term snippet in its body is kept (renders a snippet row)", () => {
  const agg = aggregateSearchResults(
    [
      hit({ slug: "locks", heading: "", anchor: "", excerpt: "", body: "optimistic lock vs pessimistic lock", terms: ["lock"], score: 5 }),
    ],
    "lock",
  );
  const a = agg.articles.find(x => x.slug === "locks")!;
  assert.equal(a.sections.length, 1); // makeSnippet(body) finds "lock" → renderable
  assert.equal(agg.totalHits, 1);
});

test("an intro hit with only a stored excerpt is kept (excerpt fallback row)", () => {
  const agg = aggregateSearchResults(
    [
      hit({ slug: "locks", heading: "", anchor: "", excerpt: "article description shown as fallback", body: "", terms: ["lock"], score: 5 }),
    ],
    "lock",
  );
  const a = agg.articles.find(x => x.slug === "locks")!;
  assert.equal(a.sections.length, 1);
});

test("article whose ONLY hit is tags-only still lists the article (title row), with zero section rows", () => {
  const agg = aggregateSearchResults(
    [
      hit({ slug: "tagged", heading: "", anchor: "", excerpt: "", body: "", terms: ["lock"], score: 8.4 }),
      // filler articles so the AND-threshold doesn't widen the mode irrelevantly
      hit({ slug: "b", anchor: "s1", body: "lock here", terms: ["lock"] }),
      hit({ slug: "c", anchor: "s1", body: "lock there", terms: ["lock"] }),
      hit({ slug: "d", anchor: "s1", body: "lock everywhere", terms: ["lock"] }),
    ],
    "lock",
  );
  const a = agg.articles.find(x => x.slug === "tagged")!;
  assert.equal(a.sections.length, 0); // nothing renderable under the title row
  assert.ok(agg.articles.includes(a), "article itself is still listed (title row renders)");
  assert.equal(a.score, 8.4);
  assert.deepEqual(a.matchedTerms, ["lock"]);
});
