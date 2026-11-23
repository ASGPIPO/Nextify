import assert from "node:assert/strict";
import test from "node:test";

import { cjkTokenize, searchOptions } from "../lib/search/index-options.ts";

/* ------------------------------------------------------------------ */
/* C++ / C# normalization                                              */
/* ------------------------------------------------------------------ */

test("cjkTokenize normalizes C++ to the single term 'cpp'", () => {
  assert.deepEqual(cjkTokenize("C++"), ["cpp"]);
  assert.deepEqual(cjkTokenize("c++"), ["cpp"]);
  // The bare 'c' collapse must not happen — no residual 'c' token.
  assert.deepEqual(cjkTokenize("C++ 并发"), ["cpp", "并发"]);
});

test("cjkTokenize normalizes C# to the single term 'csharp'", () => {
  assert.deepEqual(cjkTokenize("C#"), ["csharp"]);
  assert.deepEqual(cjkTokenize("c#"), ["csharp"]);
  assert.deepEqual(cjkTokenize("C# 与 C++ 对比"), ["csharp", "与", "cpp", "对比"]);
});

test("cjkTokenize keeps C++11 split as cpp + version number", () => {
  assert.deepEqual(cjkTokenize("C++11"), ["cpp", "11"]);
});

/* ------------------------------------------------------------------ */
/* camelCase splitting                                                 */
/* ------------------------------------------------------------------ */

test("cjkTokenize splits camelCase: full form + subwords", () => {
  assert.deepEqual(cjkTokenize("CompletableFuture"), [
    "completablefuture",
    "completable",
    "future",
  ]);
});

test("cjkTokenize splits acronym-led words: HTTPServer → http + server", () => {
  assert.deepEqual(cjkTokenize("HTTPServer"), ["httpserver", "http", "server"]);
});

test("cjkTokenize splits camelCase across underscore parts", () => {
  // full form, then part 'getUser', then its camel subwords, then part 'Name'
  assert.deepEqual(cjkTokenize("getUser_Name"), [
    "getuser_name",
    "getuser",
    "get",
    "user",
    "name",
  ]);
});

test("cjkTokenize emits a plain lowercase word exactly once (no duplicates)", () => {
  assert.deepEqual(cjkTokenize("nginx"), ["nginx"]);
  assert.deepEqual(cjkTokenize("NGINX"), ["nginx"]);
  assert.deepEqual(cjkTokenize("IPv4"), ["ipv4"]);
});

/* ------------------------------------------------------------------ */
/* underscore / hyphen separators                                      */
/* ------------------------------------------------------------------ */

test("cjkTokenize splits snake_case: full form + parts", () => {
  assert.deepEqual(cjkTokenize("user_name"), ["user_name", "user", "name"]);
  assert.deepEqual(cjkTokenize("foo_bar_baz"), ["foo_bar_baz", "foo", "bar", "baz"]);
});

test("cjkTokenize normalizes hyphen full forms to underscore so both spellings match", () => {
  // user-name and user_name must produce the same full-form token.
  assert.deepEqual(cjkTokenize("user-name"), ["user_name", "user", "name"]);
});

/* ------------------------------------------------------------------ */
/* existing latin / CJK behavior (regression)                          */
/* ------------------------------------------------------------------ */

test("cjkTokenize bigrams CJK runs (regression)", () => {
  assert.deepEqual(cjkTokenize("Nginx快速入门"), ["nginx", "快速", "速入", "入门"]);
  assert.deepEqual(cjkTokenize("处理器调度"), ["处理", "理器", "器调", "调度"]);
});

test("cjkTokenize keeps single CJK characters (length<2 gate is upstream, not here)", () => {
  assert.deepEqual(cjkTokenize("入"), ["入"]);
  assert.deepEqual(cjkTokenize("入门"), ["入门"]);
});

test("cjkTokenize drops punctuation and lowercases everything", () => {
  assert.deepEqual(cjkTokenize("Hello, World!"), ["hello", "world"]);
});

test("query processTerm uses the same tokenizer as indexing (consistency contract)", () => {
  const processTerm = searchOptions.searchOptions.processTerm;
  assert.ok(processTerm, "searchOptions.processTerm must be defined");
  for (const q of ["C++", "C#", "CompletableFuture", "user_name", "Nginx快速入门", "user-name"]) {
    assert.deepEqual(
      processTerm(q),
      cjkTokenize(q),
      `processTerm must expand '${q}' identically to cjkTokenize`,
    );
  }
  assert.strictEqual(searchOptions.tokenize, cjkTokenize);
});
