import assert from "node:assert/strict";
import test from "node:test";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
// @ts-expect-error - node test runner requires .ts extension for ESM
import { remarkObsidian } from "../lib/obsidian-images.ts";

async function process(markdown: string) {
  const file = await unified()
    .use(remarkParse)
    .use(remarkObsidian)
    .use(remarkStringify)
    .process(markdown);
  return String(file).trim();
}

test("![[file]] without size remains markdown", async () => {
  assert.equal(await process("![[file.png]]"), "![](/file.png)");
});

test("../ prefix stripped", async () => {
  assert.equal(await process("![[../pics/a.png]]"), "![](/pics/a.png)");
});

test("|number converted to <img width>", async () => {
  assert.equal(
    await process("![[a.png|507]]"),
    '<img src="/a.png" alt="" width="507">',
  );
});

test("|width|alias gives both width and alt", async () => {
  assert.equal(
    await process("![[a.png|507|Diagram]]"),
    '<img src="/a.png" alt="Diagram" width="507">',
  );
});

test("alias first, width second is also recognized", async () => {
  assert.equal(
    await process("![[a.png|Diagram|507]]"),
    '<img src="/a.png" alt="Diagram" width="507">',
  );
});

test("|non-number treated as alias, no size -> markdown (path intact)", async () => {
  assert.equal(await process("![[a.png|Alias]]"), "![Alias](/a.png)");
});

test("Special chars in alt are escaped to prevent injection", async () => {
  assert.equal(
    await process('![[a.png|507|a"b&c]]'),
    '<img src="/a.png" alt="a&quot;b&amp;c" width="507">',
  );
});
