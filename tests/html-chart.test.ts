import assert from "node:assert/strict";
import test from "node:test";
import { fromHtml } from "hast-util-from-html";
import { visit } from "unist-util-visit";
import type { Element } from "hast";
import { renderMarkdownWithMeta } from "../lib/content-build/mdx.ts";

function frames(html: string) {
  const result: Element[] = [];
  visit(fromHtml(html, { fragment: true }), "element", node => {
    if (node.tagName === "iframe") result.push(node);
    assert.notEqual(node.tagName, "script");
    assert.notEqual(node.tagName, "style");
  });
  return result;
}

test("html-chart keeps markup inside a sandbox and indexes only the title", async () => {
  const source = `<style>body{color:red}</style>
<button title='" &amp; </iframe>'>Run</button>
<script>const secretVariable = "a < b && b > c";</script>`;
  const { html, sections, toc } = await renderMarkdownWithMeta(
    '## 正文\n\n```html-chart 设备 "占比"\n' + source + '\n```\n\n下文',
  );
  const charts = frames(html);
  assert.equal(charts.length, 1);
  const attrs = charts[0].properties;
  assert.deepEqual(attrs.sandbox, ["allow-scripts"]);
  assert.equal(attrs.title, '设备 "占比"');
  assert.ok(String(attrs.dataChart).endsWith(source));
  assert.match(String(attrs.dataChart), /default-src 'none'/);
  assert.equal(attrs.src, undefined);
  assert.equal(attrs.srcDoc, undefined);
  assert.doesNotMatch(html, /code-wrapper|shiki/);
  assert.deepEqual(toc.map(item => item.text), ["正文"]);
  assert.equal(sections[1].text, '设备 "占比"\n下文');
});

test("multiple charts work in nested Markdown and alongside Mermaid", async () => {
  const { html } = await renderMarkdownWithMeta([
    "> ~~~html-chart", "> <b>first</b>", "> ~~~", "",
    "```html-chart 第二张", "<b>second</b>", "```", "",
    "```mermaid", "graph TD; A-->B", "```",
  ].join("\n"));
  const charts = frames(html);
  assert.equal(charts.length, 2);
  assert.equal(charts[0].properties.title, "交互图表");
  assert.ok(String(charts[0].properties.dataChart).endsWith("<b>first</b>"));
  assert.ok(String(charts[1].properties.dataChart).endsWith("<b>second</b>"));
  assert.match(html, /data-mermaid/);
});

test("HTML examples, raw tags and fake chart classes cannot opt in", async () => {
  const { html } = await renderMarkdownWithMeta([
    "```html", "<script>example()</script>", "```", "",
    '<pre><code class="language-html-chart">example</code></pre>', "",
    '<iframe class="html-chart" srcdoc="fake"></iframe>', "",
    "<script>raw()</script>",
  ].join("\n"));
  assert.equal(frames(html).length, 0);
  assert.match(html, /code-wrapper/);
  assert.match(html, /example/);
  assert.doesNotMatch(html, /raw\(\)|srcdoc/);
});

test("ui and html-chart keep scripts out of search, reading time and math detection", async () => {
  const code = '<script>const secret = "$ 表达式 </iframe> & <b>"</script>';
  const rendered = await renderMarkdownWithMeta([
    "开头", "", "```ui 示例", code, "```", "",
    "~~~html-chart", code, "~~~", "", "结尾",
  ].join("\n"));
  const [ui, raw] = frames(rendered.html).map(node => node.properties);
  assert.equal(ui.title, "示例");
  assert.deepEqual(ui.sandbox, ["allow-scripts"]);
  assert.equal(ui.srcDoc, undefined);
  assert.equal(ui.dataUi, raw.dataChart);
  assert.ok(String(ui.dataUi).endsWith(code));
  assert.equal(rendered.words, 6);
  assert.equal(rendered.hasMath, false);
  assert.doesNotMatch(JSON.stringify(rendered.sections), /secret|表达式/);
  assert.match(JSON.stringify(rendered.sections), /示例/);
});

test("only fenced ui blocks opt in and surrounding math is preserved", async () => {
  const rendered = await renderMarkdownWithMeta([
    '<iframe class="html-chart" data-ui="fake"></iframe>', "",
    "<pre><code class='language-ui'>fake</code></pre>", "",
    "> ```ui", "> <output>hello</output>", "> ```", "", "$x^2$",
  ].join("\n"));
  const charts = frames(rendered.html);
  assert.equal(charts.length, 1);
  assert.equal(charts[0].properties.title, "交互示例");
  assert.ok(String(charts[0].properties.dataUi).endsWith("<output>hello</output>"));
  assert.equal(rendered.hasMath, true);
  assert.match(rendered.html, /katex/);
});

test("chart titles and JavaScript are not mistaken for rendered math", async () => {
  const source = [
    "~~~ui 价格 $25", "const budget = 25", "~~~", "",
    "> ```html-chart $x$", "> <p>not counted</p>", "> ```", "",
    "最后",
  ].join("\n");
  const rendered = await renderMarkdownWithMeta(source);
  assert.equal(rendered.hasMath, false);
  assert.equal(rendered.words, 6);
  const [first, second] = frames(rendered.html);
  assert.equal(first.properties.title, "价格 $25");
  assert.equal(second.properties.title, "$x$");
  assert.match(String(first.properties.dataUi), /new MessageChannel/);
  assert.match(String(second.properties.dataChart), /new MessageChannel/);
  assert.equal((await renderMarkdownWithMeta(source + "\n\n$$\ny=2\n$$")).hasMath, true);
});

test("article flags only follow Markdown nodes, never matching HTML strings", async () => {
  const plain = await renderMarkdownWithMeta([
    '正文 class="katex" class="html-chart" data-ui="example"', "",
    '<span class="katex">price</span>', "",
    "```html", '<iframe class="html-chart" data-ui="x"></iframe>', "```",
  ].join("\n"));
  assert.equal(plain.hasMath, false);
  assert.ok((await renderMarkdownWithMeta("~~~math\nx^2\n~~~")).hasMath);
  assert.equal(plain.hasUi, false);
  assert.equal(plain.hasCharts, false);

  const raw = await renderMarkdownWithMeta('~~~html-chart\n<p>$x$</p>\n~~~');
  assert.equal(raw.hasCharts, true);
  assert.equal(raw.hasUi, false);
  assert.equal(raw.hasMath, false);

  const ui = await renderMarkdownWithMeta('> ~~~ui\n> <output>ok</output>\n> ~~~\n\n$x$');
  assert.equal(ui.hasCharts, true);
  assert.equal(ui.hasUi, true);
  assert.equal(ui.hasMath, true);
});
