import assert from "node:assert/strict";
import test from "node:test";

import { expandObsidianImages } from "../lib/obsidian-images.ts";

test("![[file]] without size remains markdown", () => {
  assert.equal(expandObsidianImages("![[file.png]]"), "![](/file.png)");
});

test("../ prefix stripped", () => {
  assert.equal(expandObsidianImages("![[../pics/a.png]]"), "![](/pics/a.png)");
});

test("|number converted to <img width>", () => {
  assert.equal(
    expandObsidianImages("![[a.png|507]]"),
    '<img src="/a.png" alt="" width="507">',
  );
});

test("|width|alias gives both width and alt", () => {
  assert.equal(
    expandObsidianImages("![[a.png|507|示意图]]"),
    '<img src="/a.png" alt="示意图" width="507">',
  );
});

test("alias first, width second is also recognized", () => {
  assert.equal(
    expandObsidianImages("![[a.png|示意图|507]]"),
    '<img src="/a.png" alt="示意图" width="507">',
  );
});

test("|non-number treated as alias, no size -> markdown (path intact)", () => {
  assert.equal(expandObsidianImages("![[a.png|别名]]"), "![](/a.png)");
});

test("Special chars in alt are escaped to prevent injection", () => {
  assert.equal(
    expandObsidianImages('![[a.png|507|a"b<c>]]'),
    '<img src="/a.png" alt="a&quot;b&lt;c&gt;" width="507">',
  );
});
