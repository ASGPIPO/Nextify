import assert from "node:assert/strict";
import test from "node:test";
import { renderMarkdown, renderMarkdownWithMeta } from "../lib/content-build/mdx.ts";

test("sanitize pipeline strips <script> and untrusted <iframe> entirely", async () => {
  const html = await renderMarkdown(
    'before\n\n<script>alert("xss")</script>\n\n<iframe src="https://evil.example/x"></iframe>\n\nafter',
  );
  // script is in the schema's strip list: element AND its text content are gone
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes("alert("));
  assert.ok(!html.includes("<iframe"));
  assert.ok(!html.includes("evil.example"));
  // surrounding prose must survive
  assert.ok(html.includes("before"));
  assert.ok(html.includes("after"));
});

test("sanitize pipeline strips event handler attributes (onerror/onclick)", async () => {
  const html = await renderMarkdown(
    '<img src="https://example.com/i.png" onerror="alert(1)">\n\n<span onclick="alert(2)">click me</span>',
  );
  assert.ok(!html.includes("onerror"));
  assert.ok(!html.includes("onclick"));
  // the elements themselves and their content stay
  assert.ok(html.includes('src="https://example.com/i.png"'));
  assert.ok(html.includes("click me"));
});

test("sanitize pipeline drops javascript: and data: hrefs (both link forms)", async () => {
  const html = await renderMarkdown(
    '[bad](javascript:alert(1)) and <a href="data:text/html;base64,PHNjcmlwdD4=">data</a>',
  );
  assert.ok(!html.includes("javascript:"));
  assert.ok(!html.includes("data:"));
  // anchors survive as plain links once the dangerous protocol is removed
  assert.ok(html.includes("<a>bad</a>"));
  assert.ok(html.includes("<a>data</a>"));
});

test("GFM task list checkboxes survive sanitization", async () => {
  const html = await renderMarkdown("- [x] done\n- [ ] todo");
  // The whitelist keeps the checkbox input (type=checkbox + disabled) and the
  // task-list classes; `checked` is explicitly allowed and retained on checked items.
  assert.ok(html.includes('<input type="checkbox" checked disabled>'));
  assert.ok(html.includes('<input type="checkbox" disabled>'));
  assert.ok(html.includes('class="task-list-item"'));
  assert.ok(html.includes("done"));
  assert.ok(html.includes("todo"));
});

test("external links get target/rel hardening; relative links stay untouched", async () => {
  const html = await renderMarkdown(
    "[ext](https://example.com/page) and [int](/archives/) and [schemeless](http:example.com) and [samescheme](https:example.com)",
  );
  assert.ok(
    html.includes(
      '<a href="https://example.com/page" target="_blank" rel="noopener noreferrer">ext</a>',
    ),
  );
  // internal navigation must not receive target=_blank
  assert.ok(html.includes('<a href="/archives/">int</a>'));
  assert.ok(
    html.includes(
      '<a href="http:example.com" target="_blank" rel="noopener noreferrer">schemeless</a>',
    ),
  );
  assert.ok(html.includes('<a href="https:example.com">samescheme</a>'));
});

test("external-link hardening covers backslash-prefixed URLs and authored target=_blank", async () => {
  const html = await renderMarkdown(
    [
      '<a href="\\\\evil.example" target="_blank">backslash</a>',
      '<a href="/archives/" target="_blank">internal</a>',
    ].join("\n\n"),
  );
  assert.ok(html.includes('<a href="\\\\evil.example" target="_blank" rel="noopener noreferrer">backslash</a>'));
  assert.ok(html.includes('<a href="/archives/" target="_blank" rel="noopener noreferrer">internal</a>'));
});

test("video poster keeps only http(s) and relative URLs", async () => {
  const html = await renderMarkdown(
    [
      '<video poster="javascript:alert(1)"></video>',
      '<video poster="https://example.com/p.jpg"></video>',
      '<video poster="/pics/p.jpg"></video>',
    ].join("\n\n"),
  );
  assert.ok(!html.includes("javascript:"));
  assert.ok(html.includes('poster="https://example.com/p.jpg"'));
  assert.ok(html.includes('poster="/pics/p.jpg"'));
});

test("image pipeline rewrites known local images and reports the ones it cannot resolve", async () => {
  const imageMap = new Map([["pics/ok.png", "0123456789abcdef.avif"]]);
  const md = [
    "![](pics/ok.png)",
    "![](pics/missing.png)",
    String.raw`<img src="E:\notes\diagram.png">`,
    "![](https://example.com/remote.png)",
    '<video poster="./pics/ok.png"></video>',
    '<video poster="pics/missing-poster.png"></video>',
    '<video poster="https://example.com/poster.jpg"></video>',
  ].join("\n\n");
  const rendered = await renderMarkdownWithMeta(md, imageMap);
  assert.deepEqual(rendered.unresolvedImages, [
    "pics/missing.png",
    "E:\\notes\\diagram.png",
    "pics/missing-poster.png",
  ]);
  assert.ok(rendered.html.includes('src="/0123456789abcdef.avif"'));
  assert.ok(rendered.html.includes('poster="/0123456789abcdef.avif"'));
  assert.ok(rendered.html.includes('poster="pics/missing-poster.png"'));
  assert.ok(rendered.html.includes('poster="https://example.com/poster.jpg"'));
  assert.deepEqual((await renderMarkdownWithMeta(md)).unresolvedImages, []);
});

/* ==================================================================== */
/* Search text extraction (renderMarkdownWithMeta → sections)            */
/* ==================================================================== */

test("search extraction: <br> (single newline) is a word boundary, not glue", async () => {
  const { sections } = await renderMarkdownWithMeta("first\nsecond");
  assert.equal(sections[0].text, "first second");
});

test("search extraction: table header and body cells stay separate words", async () => {
  const { sections } = await renderMarkdownWithMeta(
    "| Nginx | Docker |\n| --- | --- |\n| alpha | beta |",
  );
  const t = sections[0].text;
  assert.ok(t.includes("Nginx Docker"), `cells must be space-separated, got: ${JSON.stringify(t)}`);
  assert.ok(t.includes("alpha beta"));
  assert.ok(!t.includes("NginxDocker"), "adjacent header cells must not concatenate");
  assert.ok(!t.includes("alphabeta"), "adjacent body cells must not concatenate");
  assert.ok(!t.includes("Dockeralpha"), "thead/tbody boundary must not concatenate");
});

test("search extraction: list items are separated, not glued", async () => {
  const { sections } = await renderMarkdownWithMeta("- alpha\n- beta\n- gamma");
  const t = sections[0].text;
  assert.ok(t.includes("alpha beta gamma"));
  assert.ok(!t.includes("alphabeta"));
});

test("search extraction: img alt text is indexed, src is not", async () => {
  const { sections } = await renderMarkdownWithMeta(
    "before ![部署架构图](https://example.com/i.png) after",
  );
  const t = sections[0].text;
  assert.ok(t.includes("部署架构图"), "img alt must reach the index");
  assert.ok(!t.includes("example.com"), "img src must not be indexed");
  assert.ok(!t.includes("beforeafter"), "alt-less boundaries must not glue neighbors");
});

test("search extraction: empty img alt contributes nothing and does not glue neighbors", async () => {
  const { sections } = await renderMarkdownWithMeta("mid ![](/b.png) end");
  assert.equal(sections[0].text, "mid end");
});

test("search extraction: KaTeX markup still dropped, prose kept", async () => {
  const { sections } = await renderMarkdownWithMeta("before $x^2+1$ after");
  const t = sections[0].text;
  assert.ok(t.includes("before"));
  assert.ok(t.includes("after"));
  assert.ok(!t.includes("x^2"), "LaTeX source must stay out of the index");
  assert.ok(!t.includes("x2"), "KaTeX layout glyphs must stay out of the index");
});

test("footnotes link to their notes, repeated references and accessible label", async () => {
  const html = await renderMarkdown("One[^a], two[^a].\n\n[^a]: A note.");
  const links = [...html.matchAll(/href="#([^"]+)"/g)];
  assert.equal(links.length, 4);
  for (const [, target] of links) assert.ok(html.includes(`id="${target}"`), target);
  assert.ok(html.includes('aria-describedby="user-content-footnote-label"'));
  assert.ok(html.includes('id="user-content-footnote-label"'));
});

test("search extraction: code block text is still indexed", async () => {
  const { sections } = await renderMarkdownWithMeta(
    "```js\nconst x = nginx_setup();\n```",
  );
  assert.ok(sections[0].text.includes("nginx_setup()"));
});

test("search extraction: mermaid source is still indexed", async () => {
  const { sections } = await renderMarkdownWithMeta(
    "```mermaid\ngraph TD; A-->B;\n```",
  );
  assert.ok(sections[0].text.includes("graph TD"));
});

test("search extraction: paragraphs join with a newline inside a section", async () => {
  const { sections } = await renderMarkdownWithMeta("para one\n\npara two");
  assert.equal(sections[0].text, "para one\npara two");
});

test("search extraction: headings split sections and collapse inline formatting", async () => {
  const { sections, toc } = await renderMarkdownWithMeta(
    "## Deploy *Nginx* Stack\n\nbody text",
  );
  assert.equal(sections.length, 2);
  assert.equal(sections[1].headingText, "Deploy Nginx Stack");
  assert.ok(sections[1].anchor.length > 0);
  assert.equal(sections[1].text, "body text");
  assert.equal(toc[0].text, "Deploy Nginx Stack");
});

test("search extraction: blockquote prose is indexed with inner separation", async () => {
  const { sections } = await renderMarkdownWithMeta("> quoted words\n> second line");
  const t = sections[0].text;
  assert.ok(t.includes("quoted words"));
  assert.ok(t.includes("second line"));
  assert.ok(!t.includes("wordssecond"));
});

test("headings inside blockquote are included in TOC and split search sections", async () => {
  const md = `intro text\n\n> quote before\n> ## Quoted Heading\n> quote after\n\noutside after`;
  const { html, toc, sections } = await renderMarkdownWithMeta(md);

  // TOC contains the nested heading
  assert.equal(toc.length, 1);
  assert.equal(toc[0].depth, 2);
  assert.equal(toc[0].text, "Quoted Heading");
  assert.equal(toc[0].id, "quoted-heading");

  // Sections split properly on the nested heading
  assert.equal(sections.length, 2);
  assert.equal(sections[0].anchor, "");
  assert.equal(sections[0].headingText, "");
  assert.equal(sections[0].text, "intro text\nquote before");

  assert.equal(sections[1].anchor, "quoted-heading");
  assert.equal(sections[1].headingText, "Quoted Heading");
  assert.equal(sections[1].text, "quote after\noutside after");

  // HTML contains the heading with matching id
  assert.ok(html.includes('<h2 id="quoted-heading">Quoted Heading</h2>'));
});

test("controlled media: native <video> and <source> are preserved with preload=none", async () => {
  const md = `
<video src="https://example.com/demo.mp4" controls preload="auto" poster="https://example.com/poster.jpg" width="640" height="360">
  <source src="https://example.com/demo.mp4" type="video/mp4">
  <source src="https://example.com/demo.webm" type="video/webm">
</video>
`;
  const html = await renderMarkdown(md);
  assert.ok(html.includes('<video src="https://example.com/demo.mp4" controls'));
  // preload must be overridden to "none"
  assert.ok(html.includes('preload="none"'));
  assert.ok(html.includes('poster="https://example.com/poster.jpg"'));
  assert.ok(html.includes('<source src="https://example.com/demo.mp4" type="video/mp4">'));
  assert.ok(html.includes('<source src="https://example.com/demo.webm" type="video/webm">'));
});

test("controlled media: strips malicious video attributes and non-media sources", async () => {
  const md = `
<video src="https://evil.com/trojan.exe" controls onerror="alert(1)">
  <source src="https://evil.com/hack.sh" type="application/x-sh">
  <source src="javascript:alert(2)" type="video/mp4">
</video>
<video src="javascript:alert(3)"></video>
`;
  const html = await renderMarkdown(md);
  assert.ok(!html.includes("trojan.exe"));
  assert.ok(!html.includes("hack.sh"));
  assert.ok(!html.includes("javascript:"));
  assert.ok(!html.includes("onerror"));
  assert.ok(!html.includes("alert"));
});

test("controlled media: trusted Bilibili and YouTube iframes are wrapped in 16:9 container with lazy loading", async () => {
  const md = `
<iframe src="https://player.bilibili.com/player.html?bvid=BV1xx411c7mD" width="640" height="360" allowfullscreen="true"></iframe>
<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" width="640" height="360" allowfullscreen></iframe>
<iframe src="//www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>
`;
  const html = await renderMarkdown(md);
  assert.ok(html.includes('<div class="media-embed-16-9"><iframe src="https://player.bilibili.com/player.html?bvid=BV1xx411c7mD"'));
  assert.ok(html.includes('<div class="media-embed-16-9"><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"'));
  assert.ok(html.includes('<div class="media-embed-16-9"><iframe src="//www.youtube-nocookie.com/embed/dQw4w9WgXcQ"'));
  assert.ok(html.includes('loading="lazy"'));
});

test("controlled media: untrusted iframes, malicious domains, and injection attributes are completely dropped", async () => {
  const md = `
<iframe src="https://evil.example.com/embed" width="600" height="400"></iframe>
<iframe src="https://bilibili.com.attacker.com/video"></iframe>
<iframe src="javascript:alert('xss')"></iframe>
<iframe src="data:text/html,<script>alert(1)</script>"></iframe>
<iframe onload="alert(1)"></iframe>
<iframe src="https://player.bilibili.com/player.html?bvid=BV1xx411c7mD" onload="alert(2)" onerror="alert(3)"></iframe>
`;
  const html = await renderMarkdown(md);
  // Untrusted domains must not produce an iframe
  assert.ok(!html.includes("evil.example.com"));
  assert.ok(!html.includes("bilibili.com.attacker.com"));
  assert.ok(!html.includes("javascript:"));
  assert.ok(!html.includes("data:text/html"));
  // Untrusted iframes must not leave empty <iframe> tags either
  const iframeMatches = html.match(/<iframe/g) ?? [];
  assert.equal(iframeMatches.length, 1, "Only the valid bilibili iframe should survive");
  // Malicious event handlers on trusted iframe must be stripped
  assert.ok(!html.includes("onload"));
  assert.ok(!html.includes("onerror"));
  assert.ok(!html.includes("alert("));
});
