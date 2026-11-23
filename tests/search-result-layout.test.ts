import assert from "node:assert/strict";
import test from "node:test";
import type { ArticleMatch } from "../lib/search/aggregate.ts";
import {
  ARTICLE_LIMIT,
  SECTIONS_PER_ARTICLE,
  buildSearchResultLayout,
} from "../components/search/result-layout.ts";

function article(slug: string, nSections: number): ArticleMatch {
  return {
    slug,
    pageTitle: `Post ${slug}`,
    score: 10,
    matchedTerms: ["future"],
    sections: Array.from({ length: nSections }, (_, i) => ({
      anchor: `sec-${i}`,
      heading: `Heading ${i}`,
      excerpt: `excerpt ${i}`,
      body: `body text ${i}`,
      score: nSections - i,
      terms: ["future"],
    })),
  };
}

function runLayout(cases: Array<{ name: string; articles: ArticleMatch[]; showAll: boolean; expanded: string[] }>) {
  const results = Object.fromEntries(cases.map(({ name, articles, showAll, expanded }) => [
    name,
    buildSearchResultLayout(articles, { showAll, expanded: new Set(expanded) }),
  ]));
  return { ARTICLE_LIMIT, SECTIONS_PER_ARTICLE, results };
}

test("layout: unexpanded article caps sections at SECTIONS_PER_ARTICLE with hiddenSections count", () => {
  const out = runLayout([
    { name: "cap", articles: [article("future-post", 10)], showAll: false, expanded: [] },
  ]);
  assert.equal(out.SECTIONS_PER_ARTICLE, 3);
  const g = out.results.cap.renderGroups[0];
  assert.equal(g.sections.length, 3);
  assert.deepEqual(g.sections.map((s) => s.section.anchor), ["sec-0", "sec-1", "sec-2"]);
  assert.equal(g.hiddenSections, 7, "10 sections - 3 shown = 7 hidden (+N)");
  assert.equal(out.results.cap.navItems.length, 1 + 3 + 1, "article + 3 sections + toggle row");
  assert.equal(g.toggleNavIdx, 4);
  assert.equal(out.results.cap.navItems[4].kind, "sections-toggle");
});

test("layout: expanded slug lists ALL hit sections and they join the flat nav order", () => {
  const out = runLayout([
    { name: "expand", articles: [article("future-post", 10)], showAll: false, expanded: ["future-post"] },
  ]);
  const r = out.results.expand;
  assert.equal(r.renderGroups[0].sections.length, 10, "all 10 sections shown");
  assert.equal(r.renderGroups[0].hiddenSections, 0);
  assert.equal(r.navItems.length, 12, "1 article + 10 sections + toggle row (expanded still has toggle to collapse)");
  // Flat indices are contiguous and in render order: article, sections, toggle.
  assert.deepEqual(r.navItems.map((n) => n.kind), ["article", ...Array(10).fill("section"), "sections-toggle"]);
  assert.deepEqual(
    r.navItems.map((n) => (n.kind === "section" ? n.section.anchor : n.kind === "article" ? n.article.slug : n.kind === "sections-toggle" ? `toggle:${n.slug}` : n.kind)),
    ["future-post", "sec-0", "sec-1", "sec-2", "sec-3", "sec-4", "sec-5", "sec-6", "sec-7", "sec-8", "sec-9", "toggle:future-post"],
  );
  assert.deepEqual(
    r.renderGroups[0].sections.map((s) => s.navIdx),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    "every expanded section gets a flat nav index",
  );
});

test("layout: expansion is per-slug and later articles' flat indices shift accordingly", () => {
  const out = runLayout([
    {
      name: "per-slug",
      articles: [article("a-many", 10), article("b-many", 5), article("c-few", 2)],
      showAll: false,
      expanded: ["a-many"],
    },
  ]);
  const gs = out.results["per-slug"].renderGroups;
  assert.equal(gs[0].sections.length, 10, "a-many expanded → all");
  assert.equal(gs[1].sections.length, 3, "b-many NOT expanded → still capped");
  assert.equal(gs[1].hiddenSections, 2);
  assert.equal(gs[2].sections.length, 2, "c-few below cap → unchanged");
  assert.equal(gs[2].hiddenSections, 0);
  // Flat index recompute: a-many (article+10+toggle) occupies 0..11, b-many's article row lands at 12.
  assert.equal(gs[1].articleNavIdx, 12);
  assert.equal(gs[2].articleNavIdx, 12 + 1 + 3 + 1, "after b-many's own toggle row");
  assert.equal(out.results["per-slug"].navItems.length, 12 + 1 + 3 + 1 + 1 + 2);
  // b-many keeps its toggle (5 > cap); c-few (2 ≤ cap) has none.
  assert.equal(gs[1].toggleNavIdx, 12 + 1 + 3);
  assert.equal(gs[2].toggleNavIdx, null);
});

test("layout: collapsing restores the cap (toggle round-trip)", () => {
  const out = runLayout([
    { name: "collapsed", articles: [article("future-post", 10)], showAll: false, expanded: [] },
  ]);
  const g = out.results.collapsed.renderGroups[0];
  assert.equal(g.sections.length, 3);
  assert.equal(g.hiddenSections, 7);
  assert.equal(out.results.collapsed.navItems.length, 1 + 3 + 1, "collapse restores cap + toggle row");
});

test("layout: showAll / hasMore semantics unchanged by expansion", () => {
  const many = Array.from({ length: 30 }, (_, i) => article(`p${i}`, 1));
  const out = runLayout([
    { name: "limited", articles: many, showAll: false, expanded: [`p29`] },
    { name: "all", articles: many, showAll: true, expanded: [] },
  ]);
  assert.equal(out.ARTICLE_LIMIT, 24);
  assert.equal(out.results.limited.renderGroups.length, 24);
  assert.equal(out.results.limited.hasMore, true, "expansion must not affect Show more");
  assert.equal(out.results.all.renderGroups.length, 30);
  assert.equal(out.results.all.hasMore, false);
  assert.equal(out.results.limited.navItems.length, 24 + 24 + 1, "24 article + 24 section rows + show-more row");
  assert.equal(out.results.limited.navItems[48].kind, "show-more");
  assert.equal(out.results.all.navItems[53].kind, "section", "no show-more row when nothing is hidden");
});
