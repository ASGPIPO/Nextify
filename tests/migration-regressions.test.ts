/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { rehypeShikiGruvbox } from "../lib/content-build/rehype/shiki.ts";

function findNode(node: any, predicate: (candidate: any) => boolean): any {
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const match = findNode(child, predicate);
    if (match) return match;
  }
  return undefined;
}

test("the migrated document keeps the source site's language-sensitive font fallback", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");
  assert.match(layout, /<html\s+lang="en"(?=\s|>)/);
});

test("the expanded mobile table of contents remains visibly rounded", () => {
  const css = readFileSync("components/article/toc-sidebar.css", "utf8");
  assert.match(
    css,
    /\.toc-sidebar\.open\s*\{[^}]*border-radius:\s*1rem;/s,
  );
});

test("Shiki emits separate Gruvbox colors for light and dark modes", async () => {
  const tree: any = {
    type: "root",
    children: [
      {
        type: "element",
        tagName: "pre",
        properties: {},
        children: [
          {
            type: "element",
            tagName: "code",
            properties: { className: ["language-javascript"] },
            children: [{ type: "text", value: "const answer = 42;" }],
          },
        ],
      },
    ],
  };

  await rehypeShikiGruvbox()(tree);

  const pre = tree.children[0];
  assert.ok(pre.properties.className.includes("shiki-themes"));
  assert.match(pre.properties.style, /--shiki-light:/);
  assert.match(pre.properties.style, /--shiki-dark:/);

  const token = findNode(pre, (node: any) =>
    node.tagName === "span" &&
    String(node.properties?.style ?? "").includes("--shiki-light:"),
  );
  assert.ok(token, "expected at least one token with dual-theme colors");
  assert.match(token.properties.style, /--shiki-dark:/);
});

test("taxonomies merge case variants and reproduce Hugo's two orderings", async () => {
  const modulePath = "lib/taxonomy.ts";
  assert.equal(
    existsSync(modulePath),
    true,
    `${modulePath} must provide the shared taxonomy semantics`,
  );

  const {
    collectTaxonomyTerms,
    hasTaxonomyTerm,
    sortTaxonomyByCount,
    sortTaxonomyByRecency,
    taxonomySlug,
  } = await import("../lib/taxonomy.ts");

  const posts = [
    {
      date: "2026-05-19",
      tags: ["vless", "计算机网络", "代理协议"],
      categories: ["折腾"],
    },
    {
      date: "2026-01-23",
      tags: ["spring", "LinkedList"],
      categories: ["Spring"],
    },
    {
      date: "2025-12-01",
      tags: ["Spring", "linkedList", "cpp"],
      categories: ["spring"],
    },
  ];

  const terms = collectTaxonomyTerms(posts, "tags");
  const bySlug = Object.fromEntries(terms.map((term: any) => [term.slug, term]));

  assert.equal(bySlug.spring.count, 2);
  assert.equal(bySlug.spring.name, "Spring");
  assert.equal(bySlug.linkedlist.count, 2);
  assert.equal(bySlug.vless.name, "Vless");
  assert.deepEqual(
    sortTaxonomyByCount(terms).slice(0, 2).map((term: any) => term.name),
    ["LinkedList", "Spring"],
  );
  assert.deepEqual(
    sortTaxonomyByRecency(terms).slice(0, 3).map((term: any) => term.name),
    ["Vless", "代理协议", "计算机网络"],
  );
  assert.equal(taxonomySlug("Runtime Data Area"), "runtime-data-area");
  assert.equal(taxonomySlug("volatile & synchronized"), "volatile-synchronized");
  assert.equal(hasTaxonomyTerm(["SPRING"], "spring"), true);
});

test("taxonomy labels sharing a URL slug count each post once", async () => {
  const { collectTaxonomyTerms } = await import("../lib/taxonomy.ts");
  const terms = collectTaxonomyTerms(
    [
      { date: "2026-01-01", tags: ["A B", "A-B"] },
      { date: "2026-01-02", tags: ["A-B"] },
    ],
    "tags",
  );

  assert.equal(terms.length, 1);
  assert.equal(terms[0].slug, "a-b");
  assert.equal(terms[0].count, 2);
});
