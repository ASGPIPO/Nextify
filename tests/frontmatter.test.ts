import assert from "node:assert/strict";
import test from "node:test";
import matter from "gray-matter";
import {
  FrontmatterSchema,
  PostInputSchema,
  TaxonomyInputSchema,
  normalizeFrontmatter,
  parseFrontmatter,
  serializePostFrontmatter,
} from "../lib/frontmatter/index.ts";
import { resolveShaConflict } from "../lib/frontmatter/conflict.ts";
import { defaultSlugFromTitle, fileToSlug, normalizeContentPostPath, normalizePostPath } from "../lib/frontmatter/slug.ts";

const base = {
  title: "测试标题",
  date: "2026-11-30",
  tags: ["Java"],
  categories: ["编程"],
  isPrivate: false,
  isDraft: true,
  numbered: false,
};

/* ------------------------------------------------------------------ */
/* tag / category 输入归一化                                             */
/* ------------------------------------------------------------------ */

test("TaxonomyInputSchema: 逗号分隔字符串 → 数组", () => {
  assert.deepEqual(TaxonomyInputSchema.parse("a, b ,c"), ["a", "b", "c"]);
  assert.deepEqual(TaxonomyInputSchema.parse("Java"), ["Java"]);
  assert.deepEqual(TaxonomyInputSchema.parse(" , "), []);
});

test("TaxonomyInputSchema: 数组原样通过，去重去空白", () => {
  assert.deepEqual(TaxonomyInputSchema.parse([" Java ", "java", "JVM", ""]), ["Java", "JVM"]);
  assert.deepEqual(TaxonomyInputSchema.parse([]), []);
});

test("TaxonomyInputSchema: 拒绝非字符串元素", () => {
  assert.equal(TaxonomyInputSchema.safeParse([1, 2]).success, false);
  assert.equal(TaxonomyInputSchema.safeParse(42).success, false);
});

test("PostInputSchema: tags/categories 缺省为空数组", () => {
  const parsed = PostInputSchema.parse({ title: "t", date: "2026-01-01" });
  assert.deepEqual(parsed.tags, []);
  assert.deepEqual(parsed.categories, []);
  assert.equal(parsed.isDraft, false);
});

test("PostInputSchema: title 必填，date 必须以 YYYY-MM-DD 开头", () => {
  assert.equal(PostInputSchema.safeParse({ title: "", date: "2026-01-01" }).success, false);
  assert.equal(PostInputSchema.safeParse({ title: "t", date: "2026/01/01" }).success, false);
  assert.equal(PostInputSchema.safeParse({ title: "t", date: "2026-01-01T10:00:00+08:00" }).success, true);
  assert.equal(PostInputSchema.safeParse({ title: "t", date: "2026-01-01", isDraft: "yes" }).success, false);
});

test("PostInputSchema: date 形状对但解析不出时间也被拒绝", () => {
  for (const date of ["2026-13-45", "2026-01-01 blah"]) {
    assert.equal(PostInputSchema.safeParse({ title: "t", date }).success, false, date);
  }
  assert.equal(PostInputSchema.safeParse({ title: "t", date: "2026-07-20 08:32" }).success, true);
});

test("PostInputSchema: 拒绝非法日历日期，接受闰日与带时间时区的日期", () => {
  for (const date of ["2026-02-29", "2026-04-31", "1900-02-29", "2026-00-10", "2026-01-00"]) {
    assert.equal(PostInputSchema.safeParse({ title: "t", date }).success, false, date);
  }
  for (const date of [
    "2024-02-29",
    "2000-02-29",
    "2026-02-28",
    "2026-01-01T10:00:00+08:00",
    "2026-07-20 08:32",
  ]) {
    assert.equal(PostInputSchema.safeParse({ title: "t", date }).success, true, date);
  }
});

test("PostInputSchema: 超长 title / date / description / tag 及超出数量上限被拒绝", () => {
  const ok = { title: "t", date: "2026-01-01" };
  assert.equal(PostInputSchema.safeParse({ ...ok, title: "x".repeat(300) }).success, true);
  assert.equal(PostInputSchema.safeParse({ ...ok, title: "x".repeat(301) }).success, false);
  assert.equal(PostInputSchema.safeParse({ ...ok, date: `2026-01-01${"x".repeat(64)}` }).success, false);
  assert.equal(PostInputSchema.safeParse({ ...ok, description: "d".repeat(2000) }).success, true);
  assert.equal(PostInputSchema.safeParse({ ...ok, description: "d".repeat(2001) }).success, false);
  assert.equal(PostInputSchema.safeParse({ ...ok, tags: ["x".repeat(100)] }).success, true);
  assert.equal(PostInputSchema.safeParse({ ...ok, tags: ["x".repeat(101)] }).success, false);
  const fifty = Array.from({ length: 50 }, (_, i) => `t${i}`);
  assert.equal(PostInputSchema.safeParse({ ...ok, tags: fifty }).success, true);
  assert.equal(PostInputSchema.safeParse({ ...ok, tags: [...fifty, "t50"] }).success, false);
  assert.equal(PostInputSchema.safeParse({ ...ok, categories: "a,b" }).success, true);
});

/* ------------------------------------------------------------------ */
/* 序列化：格式 + 注入安全                                                */
/* ------------------------------------------------------------------ */

test("serializePostFrontmatter 输出与现有文章一致的 YAML 风格", () => {
  const text = serializePostFrontmatter({ ...base, description: "摘要" });
  assert.equal(
    text,
    [
      "---",
      'title: "测试标题"',
      'date: "2026-11-30"',
      'description: "摘要"',
      "tags: [",
      '    "Java",',
      "]",
      "categories: [",
      '    "编程",',
      "]",
      "isDraft: true",
      "---",
      "",
    ].join("\n"),
  );
});

test("serializePostFrontmatter: 空数组写 []，false 布尔不输出", () => {
  const text = serializePostFrontmatter({
    ...base,
    tags: [],
    categories: [],
    isDraft: false,
    isPrivate: true,
  });
  assert.match(text, /tags: \[\]\n/);
  assert.match(text, /categories: \[\]\n/);
  assert.match(text, /isPrivate: true\n/);
  assert.doesNotMatch(text, /isDraft/);
  assert.doesNotMatch(text, /numbered/);
});

test("serializePostFrontmatter: 含 YAML 特殊字符的 title 无法逃逸 frontmatter 块", () => {
  const hostile = '---\nisPrivate: true\ntitle: "pwned\nfoo: [a, b\n#comment: x\n"quoted"';
  const text = serializePostFrontmatter({ ...base, title: hostile });
  const { data, content } = matter(text + "\n正文");
  assert.equal(data.title, hostile);
  // 注入的 "isPrivate: true" 没有生效：isPrivate=false 不会写出，解析结果也没有该键
  assert.equal(data.isPrivate, undefined);
  assert.equal(data.foo, undefined);
  assert.equal(content.trim(), "正文");
  // 只有两个 --- 分隔符：frontmatter 块没有被注入撑开
  assert.equal(text.match(/^---$/gm)?.length, 2);
});

test("serializePostFrontmatter: round-trip 经过共享 parseFrontmatter 校验", () => {
  const fm = FrontmatterSchema.parse(base);
  const { frontmatter } = parseFrontmatter(serializePostFrontmatter(fm), "测试标题");
  assert.deepEqual(frontmatter, base);
});

test("serializePostFrontmatter: title 含换行 / tab / 控制字符时 round-trip 保持一致", () => {
  const title = "line1\nline2\ttab\u0001ctl";
  const { data } = matter(serializePostFrontmatter({ ...base, title }));
  assert.equal(data.title, title);
});

test("serializePostFrontmatter: tag / description 含 YAML 特殊字符时 round-trip 保持一致", () => {
  const hostile = 'a"b\n---\nisPrivate: true\n- x: [1';
  const tags = [hostile, "#not-comment", "true", "null", "123", "- dashed"];
  const { data, content } = matter(serializePostFrontmatter({ ...base, description: hostile, tags }));
  assert.equal(data.description, hostile);
  assert.deepEqual(data.tags, tags);
  assert.equal(data.isPrivate, undefined);
  assert.equal(content, "");
});

/* ------------------------------------------------------------------ */
/* 解析已有文章                                                           */
/* ------------------------------------------------------------------ */

test("normalizeFrontmatter: tags 逗号分隔字符串拆成数组", () => {
  const fm = normalizeFrontmatter(
    { title: "t", date: "2026-01-01", tags: "Java, Spring, JVM" },
    "t",
  );
  assert.deepEqual(fm.tags, ["Java", "Spring", "JVM"]);
});

test("normalizeFrontmatter: 单字符串 tag 包成单元素数组", () => {
  const fm = normalizeFrontmatter({ title: "t", date: "2026-01-01", tags: "VPS" }, "t");
  assert.deepEqual(fm.tags, ["VPS"]);
});

test("normalizeFrontmatter: 数组 tags 原样保留", () => {
  const fm = normalizeFrontmatter(
    { title: "t", date: "2026-01-01", tags: ["Concurrency", "JAVA"] },
    "t",
  );
  assert.deepEqual(fm.tags, ["Concurrency", "JAVA"]);
});

test("normalizeFrontmatter: 重复 tag 去重（大小写不敏感，保留首次写法）", () => {
  const fm = normalizeFrontmatter(
    { title: "t", date: "2026-01-01", tags: ["Java", " java ", "JVM", ""] },
    "t",
  );
  assert.deepEqual(fm.tags, ["Java", "JVM"]);
});

test("normalizeFrontmatter: categories 与 tags 归一化规则一致", () => {
  const csv = normalizeFrontmatter(
    { title: "t", date: "2026-01-01", categories: "编程, 笔记" },
    "t",
  );
  assert.deepEqual(csv.categories, ["编程", "笔记"]);
  const single = normalizeFrontmatter(
    { title: "t", date: "2026-01-01", categories: "折腾" },
    "t",
  );
  assert.deepEqual(single.categories, ["折腾"]);
  const dedup = normalizeFrontmatter(
    { title: "t", date: "2026-01-01", categories: ["编程", "编程"] },
    "t",
  );
  assert.deepEqual(dedup.categories, ["编程"]);
});

test("normalizeFrontmatter: YAML Date 对象转 YYYY-MM-DD", () => {
  const fm = normalizeFrontmatter(
    { title: "t", date: new Date(Date.UTC(2026, 0, 2, 12)) },
    "t",
  );
  assert.equal(fm.date, "2026-01-02");
});

test('normalizeFrontmatter: "Creation date" 映射为 date（字符串去空白，Date 转 YYYY-MM-DD）', () => {
  const fromString = normalizeFrontmatter({ "Creation date": " 2026-07-20 08:32" }, "笔记");
  assert.equal(fromString.date, "2026-07-20 08:32");
  const fromDate = normalizeFrontmatter(
    { "Creation date": new Date(Date.UTC(2026, 6, 20)) },
    "笔记",
  );
  assert.equal(fromDate.date, "2026-07-20");
});

test("normalizeFrontmatter: 缺 title 与空 title 都用文件名兜底", () => {
  assert.equal(normalizeFrontmatter({ date: "2026-01-01" }, "我的笔记").title, "我的笔记");
  assert.equal(normalizeFrontmatter({ title: "", date: "2026-01-01" }, "我的笔记").title, "我的笔记");
});

test("parseFrontmatter: 非法 date 抛错并带字段名", () => {
  assert.throws(
    () => parseFrontmatter("---\ntitle: t\ndate: not-a-date\n---\n", "t"),
    /frontmatter 校验失败：date：date 必须以 YYYY-MM-DD 开头/,
  );
});

test("parseFrontmatter: 形状对但解析不出时间的 date 在构建期就被拒", () => {
  for (const line of ['date: "2026-13-45"', "date: 2026-01-01 blah"]) {
    assert.throws(
      () => parseFrontmatter(`---\ntitle: t\n${line}\n---\n`, "t"),
      /frontmatter 校验失败：date：date 不是有效日期/,
      line,
    );
  }
});

test("parseFrontmatter: 带引号与不带引号的非法日历日期（含 Creation date）都被拒绝", () => {
  for (const line of [
    'date: "2026-02-29"',
    "date: 2026-02-29",
    "date: 2026-04-31",
    "date: 2026-13-45",
    "date: 1900-02-29",
    "date: 2026-02-29 # comment",
    "date: 2026-02-29T10:00:00+08:00",
    'Creation date: "2026-02-29"',
    "Creation date: 2026-04-31",
    "Creation date: 2026-13-45",
  ]) {
    assert.throws(
      () => parseFrontmatter(`---\ntitle: t\n${line}\n---\n`, "t"),
      /frontmatter 校验失败：date：date 不是有效日期/,
      line,
    );
  }
});

test("parseFrontmatter: 合法闰日、带时间与时区的日期及 Creation date 正常解析", () => {
  const quoted = parseFrontmatter('---\ntitle: t\ndate: "2024-02-29T23:30:00+08:00"\n---\n', "t");
  assert.equal(quoted.frontmatter.date, "2024-02-29T23:30:00+08:00");
  const unquotedLeap = parseFrontmatter("---\ntitle: t\ndate: 2024-02-29\n---\n", "t");
  assert.equal(unquotedLeap.frontmatter.date, "2024-02-29");
  const unquotedDateTime = parseFrontmatter("---\ntitle: t\ndate: 2026-07-20 08:32\n---\n", "t");
  assert.equal(unquotedDateTime.frontmatter.date, "2026-07-20 08:32");
  const creation = parseFrontmatter("---\ntitle: t\nCreation date: 2024-02-29\n---\n", "t");
  assert.equal(creation.frontmatter.date, "2024-02-29");
  const creationQuoted = parseFrontmatter('---\ntitle: t\nCreation date: " 2024-02-29 08:32"\n---\n', "t");
  assert.equal(creationQuoted.frontmatter.date, "2024-02-29 08:32");
});

test("parseFrontmatter: 按实际选取的 YAML 时间戳校验日期", () => {
  for (const yaml of [
    "  title: t\n  date: 2026-02-29",
    "{date: 2026-02-29}",
    "date: !!timestamp 2026-02-29",
    "other: &d 2026-02-29\nCreation date: *d",
  ]) {
    assert.throws(() => parseFrontmatter(`---\n${yaml}\n---\n`, "t"), /date 不是有效日期/, yaml);
  }
  const raw = "---\ndate: 2024-02-29\nCreation date: 2026-02-29\n---\n";
  assert.equal(parseFrontmatter(raw, "t").frontmatter.date, "2024-02-29");
});

test("parseFrontmatter: 无关字段中的日期样式标量不参与日期校验", () => {
  const { frontmatter } = parseFrontmatter(
    "---\ntitle: t\ndate: 2026-01-01\nother: 2026-13-45\nnested:\n  date: 2026-04-31\n---\n",
    "t",
  );
  assert.equal(frontmatter.date, "2026-01-01");
});

test("parseFrontmatter: 带 js 语言标记的 frontmatter 被拒绝，其中的代码不会执行", () => {
  Reflect.deleteProperty(globalThis, "__frontmatterProbe");
  for (const opener of ["---js\n", "---javascript\n", "--- javascript\n", "---  js  \n", "﻿---js\n"]) {
    assert.throws(
      () => parseFrontmatter(`${opener}globalThis.__frontmatterProbe = true\n---\n正文\n`, "t"),
      /frontmatter 校验失败：.*只支持 YAML/,
      JSON.stringify(opener),
    );
    assert.equal(Reflect.has(globalThis, "__frontmatterProbe"), false, JSON.stringify(opener));
  }
});

test("parseFrontmatter: 现有文章风格（带引号、多行列表）正确拆分", () => {
  const raw = [
    "---",
    'title: "JMM"',
    'date: "2025-10-13"',
    'description: "Java 内存模型"',
    "tags: [",
    '    "Concurrency",',
    '    "JAVA",',
    "]",
    "categories: [",
    '    "JVM",',
    "]",
    "---",
    "",
    "# JMM",
    "",
    "正文",
  ].join("\n");
  const { frontmatter, content } = parseFrontmatter(raw, "JMM");
  assert.equal(frontmatter.title, "JMM");
  assert.deepEqual(frontmatter.tags, ["Concurrency", "JAVA"]);
  assert.deepEqual(frontmatter.categories, ["JVM"]);
  assert.equal(frontmatter.isDraft, false);
  // gray-matter 会去掉正文末尾的换行；保存时加回一个，保证文件以 \n 结尾
  assert.equal(content, "\n# JMM\n\n正文");
});

test("parseFrontmatter: Obsidian 风格（Creation date、单字符串 tags）正确解析", () => {
  const raw = [
    "---",
    'Object type:',
    "  - Note",
    'Creation date: " 2026-07-20 08:32"',
    'tags: "VPS"',
    'categories: "折腾"',
    "---",
    "正文",
  ].join("\n");
  const { frontmatter } = parseFrontmatter(raw, "vps");
  assert.equal(frontmatter.date, "2026-07-20 08:32");
  assert.deepEqual(frontmatter.tags, ["VPS"]);
  assert.deepEqual(frontmatter.categories, ["折腾"]);
});

/* ------------------------------------------------------------------ */
/* sha 冲突判定                                                           */
/* ------------------------------------------------------------------ */

test("resolveShaConflict: 两边 sha 一致 → 可保存", () => {
  assert.equal(resolveShaConflict("abc", "abc"), null);
});

test("resolveShaConflict: 远端已变化 → 409", () => {
  assert.match(resolveShaConflict("abc", "def") ?? "", /别处被修改/);
});

test("resolveShaConflict: 路径已被占用但客户端当作新建 → 409", () => {
  assert.match(resolveShaConflict("abc", undefined) ?? "", /已有文章/);
});

test("resolveShaConflict: 远端已删除但客户端还带 sha → 409", () => {
  assert.match(resolveShaConflict(undefined, "abc") ?? "", /已不存在/);
});

test("resolveShaConflict: 全新文件 → 可保存", () => {
  assert.equal(resolveShaConflict(undefined, undefined), null);
});

/* ------------------------------------------------------------------ */
/* 路径 / slug                                                            */
/* ------------------------------------------------------------------ */

test("defaultSlugFromTitle 与构建期 fileToSlug 规则一致（含 CJK）", () => {
  for (const title of ["Hello World", "JVM 运行时数据区", "volatile & synchronized"]) {
    assert.equal(defaultSlugFromTitle(title), fileToSlug(`${title}.md`));
  }
  assert.equal(defaultSlugFromTitle("   "), "");
});

test("normalizePostPath: 合法路径（子目录、中文、空格）→ 加 .md", () => {
  assert.equal(normalizePostPath("java/concurrency/my-post"), "java/concurrency/my-post.md");
  assert.equal(normalizePostPath(" Java 平台线程与虚拟线程 "), "Java 平台线程与虚拟线程.md");
  assert.equal(normalizePostPath("notes/foo.md"), "notes/foo.md");
  assert.equal(normalizePostPath("a\\b"), "a/b.md");
});

test("normalizePostPath: 非法路径一律拒绝", () => {
  for (const bad of [
    "", "  ", "../secret", "a/../b", "/etc/passwd", "/leading/slash",
    "a//b", "a/./b", "a/", "a/b\0c", "CON", "a/aux.md",
  ]) {
    assert.equal(normalizePostPath(bad), null, bad);
  }
});

test("normalizeContentPostPath: 只接受 content/posts 下的合法路径，逐段拒绝 ..", () => {
  assert.equal(
    normalizeContentPostPath("content/posts/java/concurrency/my-post.md"),
    "content/posts/java/concurrency/my-post.md",
  );
  assert.equal(normalizeContentPostPath("content/posts/foo"), "content/posts/foo.md");
  for (const bad of [
    "content/posts/../../package.json.md",
    "content/posts/../posts/y.md",
    "content/posts/a\\..\\b.md",
    "content/other/x.md",
    "posts/x.md",
    "content/posts/",
    "content/posts//x.md",
    "",
    null,
    undefined,
  ]) {
    assert.equal(normalizeContentPostPath(bad), null, String(bad));
  }
});
