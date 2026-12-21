/** Keyboard selection must scroll both kinds of "more" button into view. */
import { loadPlaywrightOrSkip } from "./_env.mjs";
import { openSearch as openSearchModal } from "./_search.mjs";

const { chromium, chromiumPath } = await loadPlaywrightOrSkip();
const browser = await chromium.launch({ executablePath: chromiumPath, headless: true });
const page = await browser.newPage();

async function openSearch(query) {
  await page.goto("http://localhost:3000/", { waitUntil: "load" });
  await page.evaluate(() => {
    window.__scrollTargets = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...args) {
      window.__scrollTargets.push(this.className);
      return original.apply(this, args);
    };
  });
  await openSearchModal(page);
  const input = page.locator(".search-input");
  await input.fill(query);
  await page.waitForFunction(
    () => !!document.querySelector(".search-count") &&
      document.querySelectorAll(".search-results a.search-result").length > 0,
  );
  await input.focus();
}

try {
  await openSearch("Future");
  const toggle = page.locator("li[data-slug='java/concurrency/cong-future-dao-completablefuture'] .search-section-toggle");
  if (!(await toggle.count())) throw new Error("Expected a section expansion button");
  const beforeToggle = await page.evaluate(() => document.querySelectorAll(".search-result, .search-more").length);
  for (let i = 0; i < beforeToggle; i++) {
    if (await toggle.evaluate((element) => element.classList.contains("active"))) break;
    await page.keyboard.press("ArrowDown");
  }
  if (!(await toggle.evaluate((element) => element.classList.contains("active")))) {
    throw new Error("Keyboard navigation did not select the section expansion button");
  }
  if (!(await page.evaluate(() => window.__scrollTargets.some((name) =>
    typeof name === "string" && name.includes("search-section-toggle") && name.includes("active"))))) {
    throw new Error("Selected section expansion button was not scrolled into view");
  }
  console.log("✔ Section expansion button scrolls into view on keyboard selection");

  await openSearch("数据");
  const showMore = page.locator(".search-results > li > button.search-more:not(.search-section-toggle)");
  if (!(await showMore.count())) throw new Error("Expected a show-more button");
  const navCount = await page.locator(".search-results a.search-result, .search-results button.search-more").count();
  for (let i = 1; i < navCount; i++) await page.keyboard.press("ArrowDown");
  if (!(await showMore.evaluate((element) => element.classList.contains("active")))) {
    throw new Error("Keyboard navigation did not select the show-more button");
  }
  if (!(await page.evaluate(() => window.__scrollTargets.some((name) =>
    typeof name === "string" && name.includes("search-more active") && !name.includes("search-section-toggle"))))) {
    throw new Error("Selected show-more button was not scrolled into view");
  }
  console.log("✔ Show-more button scrolls into view on keyboard selection");
} finally {
  await browser.close();
}
