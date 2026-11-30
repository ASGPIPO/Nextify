/**
 * Playwright e2e record for 批2 "搜索定位与正文高亮" — transient spec
 * (search → click → mark appears → fades → placeholder → cleanup).
 *
 * NOT part of `npm test` (glob is tests/*.test.ts); run manually against the
 * dev server on :3000:
 *
 *   node tests/e2e/search-landing.e2e.mjs
 *
 * Playwright module + chromium resolve via tests/e2e/_env.mjs
 * (PLAYWRIGHT_MODULE / PLAYWRIGHT_CHROMIUM env overrides, installed package
 * otherwise; exits 0 with a notice when optional tooling is missing).
 *
 * Timeline under test (constants in components/search/SearchLanding.tsx):
 *   t=0      mark visible + centered, correction loop armed
 *   t≈1200ms fade class added (400ms CSS background fade)
 *   t≈1600ms mark unwrapped → zero-width placeholder at match position
 *   t≈2500ms correction window ends → placeholder removed
 */
import { loadPlaywrightOrSkip } from "./_env.mjs";

const BASE = "http://localhost:3000";
const { chromium, chromiumPath: EXECUTABLE } = await loadPlaywrightOrSkip();

const NGINX_POST = "/posts/nginx/nginxkuai-su-ru-men/";
const ANCHOR_FANDAI = "#反代短链接不跳转上游依赖-host-头";
const ANCHOR_YANZHENG = "#验证方法";

const consoleErrors = [];
const pageErrors = [];

const results = [];
function record(name, ok, extra = "") {
  results.push({ name, ok, extra });
  console.log(`${ok ? "✔" : "✖"} ${name}${extra ? ` — ${extra}` : ""}`);
}

const browser = await chromium.launch({ executablePath: EXECUTABLE, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => pageErrors.push(String(err)));

// Warm up the dev server (first hit pays route compilation; the ~500ms
// appearance assertion in scenario 2 is about the client-side landing flow,
// not about cold compile).
await page.goto(BASE + NGINX_POST, { waitUntil: "load" });

/** Open the search modal, type a query, wait for the debounced results. */
async function search(query) {
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".search-dialog", { state: "visible" });
  const input = page.locator(".search-input");
  await input.click();
  await input.fill(query);
  await page.waitForFunction(
    () => {
      const rows = document.querySelectorAll(".search-results a.search-result");
      return rows.length > 0 && !!document.querySelector(".search-count");
    },
    { timeout: 10000 },
  );
}

/** Snapshot of the landing mark + placeholder state. */
async function markState() {
  return page.evaluate(() => {
    const marks = [...document.querySelectorAll("mark.search-landing-mark")];
    const placeholders = document.querySelectorAll("span.search-landing-anchor").length;
    if (marks.length !== 1) return { count: marks.length, placeholders };
    const m = marks[0];
    const r = m.getBoundingClientRect();
    const bg = getComputedStyle(m).backgroundColor;
    const painted = bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)";
    return {
      count: 1,
      placeholders,
      text: m.textContent,
      fading: m.classList.contains("search-landing-mark--fade"),
      visible: r.height > 0 && painted,
      centerY: r.top + r.height / 2,
      viewportH: window.innerHeight,
    };
  });
}

/** |placeholder center − viewport center|, or null when no placeholder. */
async function placeholderDrift() {
  return page.evaluate(() => {
    const p = document.querySelector("span.search-landing-anchor");
    if (!p) return null;
    const r = p.getBoundingClientRect();
    return Math.abs(r.top + r.height / 2 - window.innerHeight / 2);
  });
}

/** Document-order check: is `mark` inside the section opened by `anchorId`? */
async function markInsideSection(anchorId) {
  return page.evaluate((id) => {
    const mark = document.querySelector("mark.search-landing-mark");
    const anchor = document.getElementById(id);
    if (!mark || !anchor) return false;
    const F = Node.DOCUMENT_POSITION_FOLLOWING;
    if (!(anchor.compareDocumentPosition(mark) & F)) return false; // before anchor
    // Section boundary = first h1-h6 of same-or-higher level after the anchor.
    const level = Number(/^h([1-6])$/i.exec(anchor.tagName)?.[1] ?? 0);
    for (const h of document.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
      if (h === anchor || !(anchor.compareDocumentPosition(h) & F)) continue;
      if (level && Number(h.tagName[1]) <= level) {
        return (mark.compareDocumentPosition(h) & F) !== 0; // mark before boundary
      }
    }
    return true; // no boundary → till end of article
  }, anchorId);
}

/** Insert an 800px block directly above the given selector's block. */
async function insertShiftAbove(selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const block = el.closest("p, li, h2, h3, h4, pre") ?? el.parentElement;
    const spacer = document.createElement("div");
    spacer.style.height = "800px";
    block.parentElement.insertBefore(spacer, block);
  }, selector);
}

/* ================= Scenario 1: home → search → click section result ================= */
await page.goto(BASE + "/", { waitUntil: "load" });
await search("反代");

// The result href must carry ?q= and a percent-encoded anchor (middle-click parity).
const href = await page.evaluate(() =>
  document.querySelector(".search-results a.search-result[href*='#']")?.getAttribute("href"),
);
record(
  "result href carries ?q= + encoded anchor",
  !!href && href.includes("q=%E5%8F%8D%E4%BB%A3") && href.includes("#") && !href.includes("反代"),
  href ?? "(none)",
);

const tClick = Date.now();
await page.click(".search-results a.search-result[href*='#']");
await page.waitForURL((u) => u.pathname === NGINX_POST && u.searchParams.get("q") === "反代");
await page.waitForSelector("mark.search-landing-mark", { timeout: 10000 });
const appearMs = Date.now() - tClick;

record("URL after section click", decodeURIComponent(new URL(page.url()).hash) === ANCHOR_FANDAI);

/* ============ Scenario 2: mark appears fast, visible, centered, in-section ============ */
const s2 = await markState();
record(
  "mark exists and is VISIBLE within ~500ms of landing",
  s2.count === 1 && s2.visible === true && appearMs < 500,
  `appeared in ${appearMs}ms, visible=${s2.visible}`,
);
record("mark text is the query term (case-insensitive)", (s2.text ?? "").toLowerCase() === "反代", s2.text ?? "");
record(
  "mark is scrolled near viewport center",
  Math.abs((s2.centerY ?? -1) - (s2.viewportH ?? 0) / 2) < 200,
  `centerY=${s2.centerY?.toFixed(0)} viewport=${s2.viewportH}`,
);
record("mark lies inside the anchor section", await markInsideSection("反代短链接不跳转上游依赖-host-头"));

/* ================= Scenario 3: Escape tears down mark + placeholder early ================= */
await page.keyboard.press("Escape"); // well inside the 1200ms visible phase
await page.waitForTimeout(150);
const afterEsc = await page.evaluate(() => ({
  marks: document.querySelectorAll("mark.search-landing-mark").length,
  ph: document.querySelectorAll("span.search-landing-anchor").length,
}));
record("Escape removes the mark immediately", afterEsc.marks === 0);
await page.waitForTimeout(2500); // past the whole 2.5s window
const afterEscLate = await page.evaluate(() => ({
  marks: document.querySelectorAll("mark.search-landing-mark").length,
  ph: document.querySelectorAll("span.search-landing-anchor").length,
}));
record(
  "no placeholder ever appears after Escape (lifecycle fully disposed)",
  afterEscLate.marks === 0 && afterEscLate.ph === 0,
);

/* ======== Scenario 4: full transient timeline + placeholder-anchored correction ======== */
// Same-page re-search exercises the unified entry (search:goto / q change).
await search("验证方法");
await page.click(".search-results a.search-result[href*='#']");
await page.waitForURL((u) => u.searchParams.get("q") === "验证方法");
await page.waitForSelector("mark.search-landing-mark", { timeout: 10000 });
const t0 = Date.now(); // ≈ mark appearance; lifecycle timers started ~now
record(
  "same-page re-search re-highlights in the NEW section",
  (await markInsideSection("验证方法")) && (await markState()).count === 1,
);
record("same-page URL hash updated", decodeURIComponent(new URL(page.url()).hash) === ANCHOR_YANZHENG);

// ~1350ms: still present, fade class added at 1200ms (removed only at 1600ms).
await page.waitForTimeout(Math.max(0, 1350 - (Date.now() - t0)));
const fading = await markState();
record(
  "mark enters fade phase (~1200ms) and is still in the DOM",
  fading.count === 1 && fading.fading === true,
);

// ~1900ms: visual mark removed, zero-width placeholder occupies the position.
await page.waitForTimeout(Math.max(0, 1900 - (Date.now() - t0)));
const swapped = await markState();
record(
  "mark removed from DOM after fade (~1600ms); placeholder remains",
  swapped.count === 0 && swapped.placeholders === 1,
);

// Inject a layout shift ABOVE the placeholder while the correction window is
// still open (expiry ≈2500ms) → ResizeObserver must re-center on the placeholder.
await insertShiftAbove("span.search-landing-anchor");
await page.waitForTimeout(Math.max(0, 2350 - (Date.now() - t0)));
const drift = await placeholderDrift();
record(
  "layout shift is corrected against the PLACEHOLDER (re-centered)",
  drift !== null && drift < 250,
  `drift=${drift?.toFixed(0)}px (+800px inserted above, within window)`,
);

// ~3300ms: correction window is over → placeholder cleaned up too.
await page.waitForTimeout(Math.max(0, 3300 - (Date.now() - t0)));
const expired = await page.evaluate(() => ({
  marks: document.querySelectorAll("mark.search-landing-mark").length,
  ph: document.querySelectorAll("span.search-landing-anchor").length,
}));
record("placeholder removed when correction window ends (~2.5s)", expired.marks === 0 && expired.ph === 0);

/* ================= Scenario 5: user scroll intent aborts correction ================= */
await search("反代");
await page.click(".search-results a.search-result[href*='#']");
await page.waitForSelector("mark.search-landing-mark", { timeout: 10000 });
await page.waitForTimeout(300);
await page.mouse.wheel(0, 240); // user intent → re-centering stops (fade lifecycle continues)
await page.waitForTimeout(150); // let the compositor apply the wheel scroll before sampling
const yAfterWheel = await page.evaluate(() => window.scrollY);
await insertShiftAbove("mark.search-landing-mark");
await page.waitForTimeout(600);
const yAfterShift = await page.evaluate(() => window.scrollY);
record(
  "user wheel stops correction (no fight)",
  yAfterWheel === yAfterShift,
  `scrollY ${yAfterWheel} → ${yAfterShift}`,
);
await page.waitForTimeout(2500); // let the whole lifecycle expire
const swept = await page.evaluate(() => ({
  marks: document.querySelectorAll("mark.search-landing-mark").length,
  ph: document.querySelectorAll("span.search-landing-anchor").length,
}));
record("after user intent, lifecycle still expires cleanly", swept.marks === 0 && swept.ph === 0);

/* ================= Scenario 6: direct URL entry (?q + anchor, hard load) ================= */
// Detour via about:blank: scenario 5 ended on the EXACT URL below, and a
// same-URL goto is optimized by Chromium into a same-document no-op (no
// reload → no mount → nothing to observe). A real user hitting Enter in the
// address bar always performs a full load, which is what we test here.
await page.goto("about:blank");
await page.goto(
  `${BASE}${NGINX_POST}?q=${encodeURIComponent("反代")}#${encodeURIComponent("反代短链接不跳转上游依赖-host-头")}`,
  { waitUntil: "load" },
);
await page.waitForSelector("mark.search-landing-mark", { timeout: 10000 });
record(
  "direct ?q=#anchor URL highlights on hard load",
  (await markState()).count === 1 && (await markInsideSection("反代短链接不跳转上游依赖-host-头")),
);

/* ================= Scenario 7: cross-page article row (no anchor → full text) ================= */
await page.goto(BASE + "/", { waitUntil: "load" });
await search("乐观锁");
await page.click(".search-results > li a.search-result:not([href*='#'])"); // article-level row
await page.waitForURL((u) => u.pathname.startsWith("/posts/") && u.searchParams.get("q") === "乐观锁" && u.hash === "");
await page.waitForSelector("mark.search-landing-mark", { timeout: 10000 });
const fullTextGeo = await markState();
record(
  "article row (no anchor) highlights first hit in FULL text",
  fullTextGeo.count === 1 && (fullTextGeo.text ?? "").includes("锁"),
  `mark="${fullTextGeo.text}"`,
);

/* ================= Scenario 8: no match → anchor fallback, no crash ================= */
await page.goto(BASE + NGINX_POST + "?q=zzqqxxnonexistent", { waitUntil: "load" });
await page.waitForTimeout(600);
const noMatch = await page.evaluate(() => ({
  marks: document.querySelectorAll("mark.search-landing-mark").length,
  ph: document.querySelectorAll("span.search-landing-anchor").length,
}));
record("unmatched query falls back silently (anchor/top, no mark)", noMatch.marks === 0 && noMatch.ph === 0);

/* ===== Scenario 9: skip KaTeX internals and restore a single prose text node ===== */
await page.goto(BASE + NGINX_POST, { waitUntil: "load" });
await page.waitForTimeout(500); // let SearchLanding's mount effect attach its event listener
await page.evaluate(() => {
  const paragraph = document.createElement("p");
  paragraph.id = "landing-dom-fixture";
  paragraph.innerHTML = '<span class="katex"><span class="katex-html">ghostterm</span></span>normal ghostterm prose';
  document.querySelector("article.content").prepend(paragraph);
  window.dispatchEvent(new CustomEvent("search:goto", {
    detail: { pathname: window.location.pathname, q: "ghostterm", hash: "" },
  }));
});
await page.waitForSelector("#landing-dom-fixture mark.search-landing-mark");
record(
  "landing skips KaTeX descendants and highlights the prose occurrence",
  await page.evaluate(() => {
    const paragraph = document.querySelector("#landing-dom-fixture");
    const mark = paragraph?.querySelector("mark.search-landing-mark");
    return mark?.textContent === "ghostterm" && !mark.closest(".katex");
  }),
);
await page.waitForTimeout(3000);
record(
  "placeholder cleanup merges the original prose into one text node",
  await page.evaluate(() => {
    const paragraph = document.querySelector("#landing-dom-fixture");
    return paragraph?.childNodes.length === 2 &&
      paragraph.childNodes[1].nodeType === Node.TEXT_NODE &&
      paragraph.childNodes[1].textContent === "normal ghostterm prose" &&
      !paragraph.querySelector(".search-landing-anchor, .search-landing-mark");
  }),
);
await page.evaluate(() => {
  history.replaceState(null, "", "#验证方法");
  window.dispatchEvent(new CustomEvent("search:goto", {
    detail: { pathname: window.location.pathname, q: "ghostterm", hash: "" },
  }));
});
await page.waitForSelector("#landing-dom-fixture mark.search-landing-mark");
record(
  "same-page article result clears an old section hash for full-article matching",
  await page.locator("#landing-dom-fixture mark.search-landing-mark").count() === 1,
);
await page.keyboard.press("Escape");

/* ================= Scenario 10: no empty result rows (regression, query "lock") ================ */
// User report: searching "lock" rendered a completely empty <a class="search-result">
// for le-guan-suo-bei-guan-suo — its intro doc matched via TAGS only (empty
// heading/excerpt/body) and aggregated into a content-less section row.
await page.goto(BASE + "/", { waitUntil: "load" });
await search("lock");
const lockRows = await page.evaluate(() =>
  [...document.querySelectorAll(".search-results a.search-result")].map((a) => ({
    href: a.getAttribute("href"),
    text: (a.textContent ?? "").trim(),
  })),
);
const emptyRows = lockRows.filter((r) => r.text === "");
// Article-level rows carry no '#': exactly one per slug (the article title
// row); section rows under it are legitimate as long as they are non-empty.
const suoArticleRows = lockRows.filter(
  (r) => r.href?.startsWith("/posts/java/concurrency/le-guan-suo-bei-guan-suo/") && !r.href.includes("#"),
);
record(
  "query 'lock': no empty result rows, article title row appears once (tags-only intro hit hidden)",
  emptyRows.length === 0 && suoArticleRows.length === 1,
  `${lockRows.length} rows, title-row ×${suoArticleRows.length}, empty ×${emptyRows.length}`,
);

/* ================= Console health ================= */
const relevantErrors = consoleErrors.filter(
  (t) => !t.includes("favicon") && !t.includes("404") && !t.includes("net::"),
);
record(
  "no console errors / page errors",
  relevantErrors.length === 0 && pageErrors.length === 0,
  relevantErrors.length ? relevantErrors[0].slice(0, 160) : `${consoleErrors.length} ignored (favicon/net)`,
);

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} e2e assertions passed`);
if (failed.length) {
  console.error("FAILED:", failed.map((f) => f.name).join(" | "));
  process.exit(1);
}
