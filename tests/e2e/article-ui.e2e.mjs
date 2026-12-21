import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mountCharts } from "../../components/article/mount-charts.ts";
import { renderMarkdownWithMeta } from "../../lib/content-build/mdx.ts";
import { isPublic } from "../../lib/content-types.ts";
import { postPath } from "../../lib/routes.ts";
import { loadPlaywrightOrSkip } from "./_env.mjs";

const { chromium, chromiumPath } = await loadPlaywrightOrSkip();
const { ARTICLE_UI, POSTS } = await import("../../.content-cache/posts-data.ts");
const browser = await chromium.launch({ executablePath: chromiumPath });
async function loadBlankOrigin(target) {
  await target.route("http://article-ui.test/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: '<!doctype html><meta charset="utf-8">',
    }),
  );
  await target.goto("http://article-ui.test/");
}
const page = await browser.newPage({
  baseURL: process.env.BASE_URL,
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});
const errors = [];
const files = [];
page.on("pageerror", error => errors.push(error.message));
page.on("request", request => {
  const { pathname } = new URL(request.url());
  if (pathname.startsWith("/article-ui/")) files.push(pathname);
});

try {
  if (process.env.BASE_URL) {
    const published = POSTS.filter(post => isPublic(post.frontmatter));
    for (const hasUi of [false, true]) {
      const post = published.find(item => item.hasUi === hasUi);
      if (!post) continue;
      const response = await page.goto(postPath(post.slug));
      assert.ok(response.ok());
      assert.equal((await response.text()).includes(".ui-chart-matrix {"), hasUi);
      if (!hasUi) continue;
      const live = page.locator("article.content iframe.html-chart").first();
      await page.waitForFunction(() => document.querySelector("article.content iframe.html-chart")?.style.height);
      await live.scrollIntoViewIfNeeded();
      assert.equal(await page.locator("article.content iframe[data-ui]").count(), 0);
      const noScript = await browser.newPage({ javaScriptEnabled: false, baseURL: process.env.BASE_URL });
      await noScript.goto(postPath(post.slug));
      const notice = noScript.locator(".post-body noscript");
      assert.ok(await notice.isVisible());
      assert.match(await notice.textContent(), /本文包含交互示例/);
      assert.equal(await noScript.locator("article.content iframe.html-chart").first().isVisible(), false);
      await noScript.close();
    }
    assert.deepEqual(files, []);
  }
  await loadBlankOrigin(page);

  const fixture = await readFile(new URL("./fixtures/article-ui.md", import.meta.url), "utf8");
  const rendered = await renderMarkdownWithMeta(fixture);
  const tabErrors = [];
  page.on("console", message => {
    if (message.type() === "error" && message.text().includes("标签组初始化失败")) tabErrors.push(message.text());
  });
  await page.setContent(`<style>iframe{width:100%;border:0}</style><article class="content">${rendered.html}</article>`);
  await page.addScriptTag({ content: mountCharts.toString() });
  const chart = page.locator("iframe.html-chart").first();
  const frame = chart.contentFrame();
  await page.evaluate(assets => {
    window.sources = new WeakMap();
    window.mountCharts(assets, document, window.sources)();
    window.cleanup = window.mountCharts(assets + "<script>window.oldBundle = true</script>", document, window.sources);
  }, ARTICLE_UI);
  await frame.locator(".ui-chart-readout").waitFor();
  assert.equal(await frame.locator("body").evaluate(() => window.oldBundle), true);
  await page.evaluate(assets => {
    window.cleanup();
    const stop = window.mountCharts(assets, document, window.sources);
    stop();
    window.cleanup = window.mountCharts(assets + "<script>window.newBundle = true</script>", document, window.sources);
  }, ARTICLE_UI);
  await page.waitForFunction(() => document.querySelector("iframe").srcdoc.includes("window.newBundle"));
  await frame.locator(".ui-chart-readout").waitFor();
  assert.deepEqual(await frame.locator("body").evaluate(() => [!!window.oldBundle, !!window.newBundle]), [false, true]);
  await page.locator("iframe[title=标签组隔离]").contentFrame().getByRole("tab", { name: "有效" }).waitFor();
  assert.ok(tabErrors.length > 0);
  const readout = frame.locator(".ui-chart-readout");
  await readout.waitFor();
  assert.deepEqual(files, []);
  assert.equal(await chart.getAttribute("data-ui"), null);
  await page.waitForFunction(() => parseFloat(document.querySelector("iframe.html-chart").style.height) > 150);
  assert.ok(await frame.locator("body").evaluate(el => el.scrollHeight <= innerHeight + 1));
  assert.match(await readout.innerText(), /甲 3\s+乙 3/);
  const month = frame.locator(".ui-chart-item[aria-pressed=true]");
  assert.ok(await month.evaluate(el => {
    const [a, b] = [...el.querySelectorAll("i")].map(i => i.getBoundingClientRect());
    return a.right <= b.left && a.height === b.height && a.height > 0;
  }));
  await month.press("End");
  await frame.getByText("按月").press("ArrowRight");
  await frame.locator(".ui-chart-vertical svg").first().waitFor();
  assert.match(await readout.innerText(), /甲 4\s+乙 5/);

  const dark = await frame.locator("html").evaluate(el => el.classList.contains("darkmode"));
  await page.evaluate(() => document.documentElement.classList.toggle("darkmode"));
  await frame.locator(dark ? "html:not(.darkmode)" : "html.darkmode").waitFor();
  assert.match(await readout.innerText(), /甲 4\s+乙 5/);
  assert.equal(await frame.locator("body").evaluate(el => el.scrollWidth <= innerWidth), true);

  const demo = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  demo.on("pageerror", error => errors.push(error.message));
  await loadBlankOrigin(demo);
  const examples = await readFile(new URL("../../examples/intelligent-ui.md", import.meta.url), "utf8");
  const { html } = await renderMarkdownWithMeta(examples + `

~~~html-chart raw
<style>button { color: rgb(12, 34, 56) }</style>
<div style="height:210px"><button>展开</button></div>
<script>
  document.querySelector("button").onclick = event => {
    event.target.parentElement.style.height = "370px"
    event.target.textContent = "已展开"
  }
</script>
~~~`);
  await demo.setContent(`<style>:root{--bg:#fff;--blue:#076678;--orange:#af3a03}iframe{display:block;width:100%;border:0}</style>
    <article class="content">${html}</article>`);
  await demo.evaluate(() => {
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      get() { throw new TypeError("Illegal invocation"); },
    });
  });
  await demo.evaluate(mountCharts, ARTICLE_UI);
  const block = title => demo.locator(`iframe[title="${title}"]`).contentFrame();
  const cost = block("请求耗时分解与一周趋势");
  await cost.getByText("占比", { exact: true }).tap();
  await cost.locator(".ui-chart-item").nth(1).tap();
  assert.match(await cost.locator("#name").innerText(), /首页/);
  assert.equal(await cost.locator(".ui-chart-item b").nth(1).innerText(), "152");
  assert.ok(await cost.locator(".ui-chart-spark path").getAttribute("d"));

  const search = block("二分查找过程");
  for (const value of ["38", "31"]) {
    await search.getByText("下一步").tap();
    await search.locator(".mid").filter({ hasText: value }).waitFor();
    assert.equal(await search.locator(".mid").innerText(), value);
  }
  assert.ok(await search.getByText("下一步").isDisabled());
  const calculator = block("图片流量试算");
  await calculator.locator("input[type=number]").fill("10000");
  assert.equal(await calculator.locator("#cost").innerText(), "2.80 GB");
  const matrix = block("分时缓存命中率与未命中次数");
  await matrix.getByText("未命中次数").tap();
  assert.equal(await matrix.locator("td").first().innerText(), "150");
  const tabs = block("数组遍历的边界条件");
  await tabs.getByRole("tab", { name: "对比" }).press("End");
  assert.ok(await tabs.locator("#why").isVisible());
  await tabs.locator("body").evaluate(body => {
    const group = document.createElement("div");
    group.setAttribute("aria-orientation", "vertical");
    group.innerHTML = '<button aria-controls="one">一</button><button aria-controls="two">二</button>';
    body.insertAdjacentHTML("beforeend", '<p id="one">第一</p><p id="two">第二</p>');
    body.append(group);
    window.ui.tabs(group);
  });
  await tabs.getByRole("tab", { name: "一", exact: true }).press("ArrowDown");
  assert.ok(await tabs.locator("#two").isVisible());
  await assert.rejects(tabs.locator("body").evaluate(() => {
    const group = document.createElement("div");
    group.innerHTML = '<button aria-controls="missing">失效</button>';
    window.ui.tabs(group);
  }), /aria-controls/);
  const raw = demo.locator("iframe[title=raw]");
  await raw.scrollIntoViewIfNeeded();
  await demo.waitForFunction(() => document.querySelector("iframe[title=raw]").style.height === "210px");
  assert.equal(await raw.contentFrame().locator("body").evaluate(() => typeof window.ui), "undefined");
  const expand = raw.contentFrame().getByRole("button", { name: "展开" });
  assert.equal(await expand.evaluate(el => getComputedStyle(el).color), "rgb(12, 34, 56)");
  await expand.tap();
  await raw.contentFrame().getByText("已展开").waitFor();
  await demo.waitForFunction(() => document.querySelector("iframe[title=raw]").style.height === "370px");
  const rawBody = raw.contentFrame().locator("body");
  await rawBody.evaluate(body => { body.querySelector("div").style.height = "10100px"; });
  await demo.waitForFunction(() => document.querySelector("iframe[title=raw]").style.height === "10000px");
  assert.equal(await rawBody.evaluate(() => getComputedStyle(document.documentElement).overflowY), "auto");
  await rawBody.evaluate(body => body.replaceChildren());
  await demo.waitForFunction(() => document.querySelector("iframe[title=raw]").style.height === "1px");
  await demo.evaluate(() => document.documentElement.classList.add("darkmode"));
  await calculator.locator("html.darkmode").waitFor();
  assert.equal(await calculator.locator("#cost").innerText(), "2.80 GB");
  assert.equal(await demo.locator("[data-ui], [data-chart]").count(), 0);

  const result = await cost.locator("#cost").evaluate(root => {
    const draw = (method, values, options) => window.ui[method](root, {
      labels: values.map((_, i) => String(i)), series: [{ name: "值", values }], ...options,
    });
    const text = selector => [...root.querySelectorAll(selector)].map(el => el.textContent);
    draw("bars", [-2, 4, null], { orientation: "vertical" });
    const ticks = text(".ui-chart-ticks span");
    const [minus, plus] = [...root.querySelectorAll("i")].map(el => el.getBoundingClientRect());
    const aligned = Math.abs(minus.top - plus.bottom) < 1;
    draw("line", [1, 2, null, 12, 13]);
    const paths = root.querySelector("path").getAttribute("d").match(/M/g).length;
    draw("bars", [4], { format: (value, k) => value + ["次"][k] });
    const amount = text("b");
    draw("bars", [0, 4], { mode: "percent" });
    const shares = text("b");
    draw("bars", [1, 2], { mode: "percent", series: [
      { name: "A", values: [1, 2] }, { name: "B", values: [3, 2] },
    ], summary: (values, i) => i + "/" + Math.max(...values) });
    const summaries = text("b");
    draw("heatmap", [0, 1], { scale: "column", series: [
      { name: "A", values: [0, 1] }, { name: "B", values: [null, 100] },
    ] });
    const cells = text("td");
    const backgrounds = [...root.querySelectorAll("td")].map(el => getComputedStyle(el).backgroundColor);
    return { ticks, aligned, paths, amount, shares, summaries, cells, backgrounds };
  });
  assert.deepEqual(result.ticks, ["4", "2", "0", "-2"]);
  assert.ok(result.aligned);
  await assert.rejects(cost.locator("#cost").evaluate(root => {
    window.ui.bars(root, { labels: ["A"], mode: "percent", series: [{ name: "X", values: [null] }] });
  }), /非负数/);
  assert.equal(result.paths, 2);
  assert.deepEqual(result.amount, ["4次"]);
  assert.deepEqual(result.shares, ["—", "100%"]);
  assert.deepEqual(result.summaries, ["0/3", "1/2"]);
  assert.deepEqual(result.cells, ["0", "—", "1", "100"]);
  assert.equal(result.backgrounds[0], result.backgrounds[1]);
  assert.equal(result.backgrounds[2], result.backgrounds[3]);
  assert.notEqual(result.backgrounds[0], result.backgrounds[2]);
  const bezier = block("二次贝塞尔曲线的线性插值");
  await bezier.getByRole("slider").press("End");
  assert.equal(await bezier.locator("#point").getAttribute("cx"), "300");
  assert.equal(await bezier.locator("#position").innerText(), "(300.0, 136.0)");

  const rate = block("凌晨的请求速率");
  assert.equal(await rate.locator("path[fill]").count(), 1);
  assert.equal((await rate.locator("path[fill]").getAttribute("d")).match(/Z/g).length, 2);
  await rate.locator(".ui-chart-item[aria-pressed=true]").press("End");
  await rate.getByRole("button", { name: "面积" }).press("ArrowRight");
  assert.equal(await rate.locator("path[fill]").count(), 0);
  assert.match(await rate.locator("output").innerText(), /7时.*45 次\/秒/s);

  const size = block("首屏资源构成");
  await size.locator(".ui-chart-item").first().press("ArrowDown");
  assert.match(await size.locator("output").innerText(), /脚本.*176 KB.*22%/s);
  await size.locator("#size").evaluate(root => {
    window.ui.pie(root, { labels: ["A", "B"], values: [1, 1] });
  });
  const pie = size.locator(".ui-chart-circle");
  const bounds = await pie.boundingBox();
  await pie.tap({ position: { x: bounds.width * .25, y: bounds.height * .5 } });
  assert.match(await size.locator("output").innerText(), /B.*50%/s);
  await size.locator("#size").evaluate(root => window.ui.pie(root, { labels: ["A"], values: [0] }));
  assert.match(await size.locator("#size").innerText(), /暂无占比/);

  const scatter = block("大小与耗时");
  await scatter.locator(".ui-chart-point").first().press("End");
  assert.match(await scatter.locator("output").innerText(), /脚本.*102 KB.*112 ms/s);
  const bins = block("请求耗时分布");
  await bins.locator(".ui-chart-item").first().press("End");
  assert.match(await bins.locator("output").innerText(), /50–60.*请求数 1/s);
  assert.deepEqual(await bins.locator(".ui-chart-item").evaluateAll(items =>
    items.map(item => item.getAttribute("aria-label").split(" ").at(-1))), ["4", "6", "2", "1", "1"]);

  const log = block("响应记录");
  await log.getByRole("button", { name: "耗时" }).tap();
  assert.equal(await log.locator("tbody td").first().innerText(), "/tags");
  await log.getByRole("searchbox").fill("200");
  assert.equal(await log.locator("tbody tr").count(), 2);
  await log.getByRole("button", { name: "耗时" }).press("Enter");
  assert.equal(await log.locator("tbody td").first().innerText(), "/posts");
  await log.getByRole("searchbox").fill("无结果");
  assert.equal(await log.getByRole("status").innerText(), "暂无匹配数据");

  const steps = block("先进先出");
  await steps.getByText("下一步").tap();
  assert.equal(await steps.locator("#queue").innerText(), "A → B");
  await steps.getByRole("slider").press("End");
  assert.ok(await steps.getByText("下一步").isDisabled());
  assert.equal(await steps.locator("#queue").innerText(), "B");

  const quiz = block("队列小测");
  await quiz.getByRole("button", { name: "A", exact: true }).tap();
  assert.match(await quiz.getByRole("status").innerText(), /正确答案是「C」/);
  await quiz.getByText("再试一次").tap();
  await quiz.getByRole("button", { name: "C", exact: true }).press("Enter");
  assert.match(await quiz.getByRole("status").innerText(), /回答正确/);

  await checkBindings(frame);
  await checkNarrowChart(page, frame);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

async function checkBindings(frame) {
  const state = await frame.locator("body").evaluate(body => {
    const group = document.createElement("div");
    group.innerHTML = `<input type="range" min="0" max="1" step="0.1" data-bind="ratio">
      <output data-bind="ratio"></output>
      <button data-bind="ratio" data-step="0.1">+</button>
      <div class="tabs" data-bind="active"><button value="true">开</button><button value="false">关</button></div>
      <p data-show="active">说明</p>`;
    body.append(group);
    const slider = group.querySelector("input");
    const plus = group.querySelector("button");
    const readings = [];
    const set = window.ui.bind({ ratio: 0, active: true }, ({ ratio }) => {
      readings.push([ratio, slider.valueAsNumber, group.querySelector("output").value]);
    }, group);
    for (let i = 0; i < 10; i++) plus.click();
    const atLimit = plus.disabled;
    set({ ratio: .44 });
    group.querySelector("[value=false]").click();
    const hidden = group.querySelector("p").hidden;
    group.innerHTML = `<input type="range" min="200" max="480" step="50" data-bind="speed">
      <button data-bind="speed" data-step="10">+</button>`;
    let speed;
    window.ui.bind({ speed: 400 }, state => { speed = state.speed; }, group);
    group.querySelector("button").click();
    return { atLimit, readings, hidden, speed, disabled: group.querySelector("button").disabled };
  });
  assert.ok(state.hidden && state.atLimit);
  assert.equal(state.speed, 450);
  assert.ok(state.disabled);
  assert.deepEqual(state.readings[10], [1, 1, "1"]);
  assert.deepEqual(state.readings.at(-1), [.4, .4, "0.4"]);
  for (const [value, slider, text] of state.readings) {
    assert.equal(slider, value);
    assert.equal(text, String(value));
  }
}

async function checkNarrowChart(page, frame) {
  await page.setViewportSize({ width: 320, height: 700 });
  await frame.locator("body").evaluate(body => {
    const chart = document.createElement("div");
    chart.hidden = true;
    const labels = Array.from({ length: 30 }, (_, i) => i + 1);
    body.replaceChildren(chart);
    window.ui.line(chart, { labels, series: [{ name: "请求", values: labels }], selected: 29 });
    chart.hidden = false;
  });
  const current = frame.locator(".ui-chart-item[aria-pressed=true]");
  const visible = () => current.evaluate(el => {
    const item = el.getBoundingClientRect();
    const container = el.closest(".ui-chart-scroll").getBoundingClientRect();
    const axis = document.querySelector(".ui-chart-ticks").getBoundingClientRect();
    return axis.left >= 0 && axis.right <= container.left &&
      item.left >= container.left - 1 && item.right <= container.right + 1;
  });
  await current.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  assert.ok(await visible());
  await current.press("Home");
  assert.ok(await visible());
  await current.press("End");
  assert.ok(await visible());
}
