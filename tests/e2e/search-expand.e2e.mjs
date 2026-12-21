/**
 * Fix 2 e2e record — "+N more sections" must be enterable.
 *
 * Bug (Medium): each article listed only its 3 best hit sections; "+N more
 * sections" was plain text inside the article link, and "Show more" only added
 * articles. Query "Future" → one article has 10 hit sections, 7 unreachable.
 *
 * Fix: "+N more sections" is a real toggle button (click AND keyboard Enter)
 * that expands the article's full hit-section list into the flat ↑↓ navigation
 * order; clicking again collapses; a new query resets expansion.
 *
 *   node tests/e2e/search-expand.e2e.mjs   (dev server on :3000)
 */
import { loadPlaywrightOrSkip } from "./_env.mjs";
import { openSearch } from "./_search.mjs";

const BASE = "http://localhost:3000";
const { chromium, chromiumPath } = await loadPlaywrightOrSkip();

const SLUG = "java/concurrency/cong-future-dao-completablefuture";
const ARTICLE_LI = `li[data-slug="${SLUG}"]`;
const SECTION_ROWS = `${ARTICLE_LI} ul a.search-result`;
const TOGGLE = `${ARTICLE_LI} button.search-section-toggle`;

const results = [];
function record(name, ok, extra = "") {
  results.push({ name, ok, extra });
  console.log(`${ok ? "✔" : "✖"} ${name}${extra ? ` — ${extra}` : ""}`);
}

const browser = await chromium.launch({ executablePath: chromiumPath, headless: true });
const page = await browser.newPage();
const input = page.locator(".search-input");

/** Open modal + type query + wait for aggregated results. */
async function search(query) {
  await openSearch(page);
  const input = page.locator(".search-input");
  await input.click();
  await input.fill(query);
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".search-results a.search-result").length > 0 &&
      !!document.querySelector(".search-count"),
    { timeout: 20000 },
  );
}

const sectionCount = () => page.locator(SECTION_ROWS).count();
const toggleText = () => page.locator(TOGGLE).textContent();

/* ============ 1. Default state: 3 sections + "+N more sections" toggle ============ */
await page.goto(BASE + "/", { waitUntil: "load" });
await search("Future");
const shown0 = await sectionCount();
const toggle0 = (await toggleText())?.trim() ?? "";
const hidden = Number(/\+(\d+) more sections/.exec(toggle0)?.[1] ?? 0);
const total = shown0 + hidden;
record(
  "default: article lists 3 hit sections, +N toggle present",
  shown0 === 3 && hidden > 0,
  `sections=${shown0}, toggle="${toggle0}"`,
);
record(
  "toggle is a focusable button with aria-expanded=false",
  (await page.locator(TOGGLE).getAttribute("aria-expanded")) === "false" &&
    (await page.locator(TOGGLE).isEnabled()),
);

/* ============ 2. Click expands ALL hit sections ============ */
await page.click(TOGGLE);
await page.waitForFunction(
  ({ sel, expected }) => document.querySelectorAll(sel).length === expected,
  { sel: SECTION_ROWS, expected: total },
  { timeout: 5000 },
);
const toggle1 = (await toggleText())?.trim() ?? "";
record(
  `click expands to all ${total} hit sections, toggle flips to collapse`,
  (await sectionCount()) === total && toggle1 === "Show fewer sections",
  `sections=${total}, toggle="${toggle1}", aria-expanded=${await page.locator(TOGGLE).getAttribute("aria-expanded")}`,
);

/* ============ 3. Expanded sections join the ↑↓ order (hidden ones reachable) ============ */
// The 4th section was unreachable before the fix. Mouse movement while
// clicking the toggle may have hovered rows (moving the selection), so walk
// ↑ to the top first, then ↓ deterministically until the active row IS that
// previously hidden section. Enter must then navigate to its anchor.
const hiddenHref = await page.evaluate(
  (sel) => document.querySelectorAll(sel)[3].getAttribute("href"),
  SECTION_ROWS,
);
await input.focus();
for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowUp");
const topHref = await page.evaluate(
  () => document.querySelector(".search-result.active")?.getAttribute("href") ?? "",
);
record("↑ clamps at the article row (top of the flat order)", !topHref.includes("#"), topHref);
let reached = false;
let presses = 0;
for (; presses < 20 && !reached; presses++) {
  await page.keyboard.press("ArrowDown");
  reached =
    (await page.evaluate(
      () => document.querySelector(".search-result.active")?.getAttribute("href") ?? "",
    )) === hiddenHref;
}
record(
  "previously hidden section becomes reachable via ArrowDown",
  reached,
  `${presses} ↓ presses → active href ${reached ? decodeURIComponent(hiddenHref ?? "") : "(not reached)"}`,
);
await page.keyboard.press("Enter");
await page.waitForURL((u) => u.pathname === `/posts/${SLUG}/` && u.hash !== "", { timeout: 20000 });
record(
  "Enter on the hidden section navigates to its anchor with ?q=",
  new URL(page.url()).searchParams.get("q") === "Future" && decodeURIComponent(new URL(page.url()).hash).length > 1,
  new URL(page.url()).pathname + decodeURIComponent(new URL(page.url()).hash),
);

/* ============ 4. Fresh search session starts collapsed ============ */
await page.goto(BASE + "/", { waitUntil: "load" });
await search("Future");
record("new search session starts collapsed", (await sectionCount()) === shown0);

/* ============ 5. Keyboard Enter on the toggle button collapses ============ */
await page.click(TOGGLE); // expand
await page.waitForFunction(
  ({ sel, expected }) => document.querySelectorAll(sel).length === expected,
  { sel: SECTION_ROWS, expected: total },
);
await page.locator(TOGGLE).focus();
await page.keyboard.press("Enter"); // button: Enter fires click natively
await page.waitForFunction(
  ({ sel, expected }) => document.querySelectorAll(sel).length === expected,
  { sel: SECTION_ROWS, expected: shown0 },
  { timeout: 5000 },
);
record(
  `keyboard Enter on the toggle collapses back to ${shown0} (+${hidden} again)`,
  (await toggleText())?.trim() === toggle0,
);

/* ============ 6. Typing a new query resets expansion ============ */
await page.click(TOGGLE); // expand again
await page.waitForFunction(
  ({ sel, expected }) => document.querySelectorAll(sel).length === expected,
  { sel: SECTION_ROWS, expected: total },
);
await input.click();
await input.fill("future"); // new query string → expansion must reset
await page.waitForFunction(
  () => {
    const c = document.querySelector(".search-count");
    return !!c && c.textContent?.includes("matches");
  },
  { timeout: 10000 },
);
await page.waitForTimeout(200); // let the reset list settle
record(
  `new query resets expansion (${shown0} sections, +${hidden} toggle)`,
  (await sectionCount()) === shown0 && (await toggleText())?.trim() === toggle0,
  `sections=${await sectionCount()}, toggle="${(await toggleText())?.trim()}"`,
);

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} e2e assertions passed`);
if (failed.length) {
  console.error("FAILED:", failed.map((f) => f.name).join(" | "));
  process.exit(1);
}
