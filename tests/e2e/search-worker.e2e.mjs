/**
 * Playwright e2e test for Web Worker search (批3c).
 * Verifies Ctrl+K opens modal, queries via search.worker.ts,
 * checks results and latency, ensures no console errors.
 *
 * Playwright module + chromium resolve via tests/e2e/_env.mjs
 * (PLAYWRIGHT_MODULE / PLAYWRIGHT_CHROMIUM env overrides, installed package
 * otherwise; exits 0 with a notice when optional tooling is missing).
 */
import { loadPlaywrightOrSkip } from "./_env.mjs";

const BASE = "http://localhost:3000";
const { chromium, chromiumPath: EXECUTABLE } = await loadPlaywrightOrSkip();

const consoleErrors = [];
const pageErrors = [];

const browser = await chromium.launch({ executablePath: EXECUTABLE, headless: true });
const page = await browser.newPage();

page.on("console", (msg) => {
  if (msg.type() === "error") {
    consoleErrors.push(msg.text());
  }
});
page.on("pageerror", (err) => pageErrors.push(String(err)));

try {
  await page.goto(BASE, { waitUntil: "load" });

  // 1. Open search modal with Ctrl+K
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".search-dialog", { state: "visible" });
  console.log("✔ Search modal opened via Ctrl+K");

  // 2. Type "lock" into search input
  const input = page.locator(".search-input");
  const t0 = performance.now();
  await input.fill("lock");

  // 3. Wait for results to render from Web Worker
  await page.waitForFunction(
    () => {
      const rows = document.querySelectorAll(".search-results a.search-result");
      const count = document.querySelector(".search-count");
      return rows.length > 0 && !!count;
    },
    { timeout: 5000 },
  );
  const latency = Math.round(performance.now() - t0);
  console.log(`✔ Search for "lock" rendered in ${latency}ms`);

  const countText = await page.locator(".search-count").textContent();
  const rowCount = await page.locator(".search-results a.search-result").count();
  console.log(`✔ Results count banner: "${countText?.trim()}" (${rowCount} clickable items)`);

  if (!countText || !countText.includes("matches")) {
    throw new Error(`Unexpected search-count text: ${countText}`);
  }

  // 4. Verify no console / page errors
  const realConsoleErrors = consoleErrors.filter(
    (e) => !e.includes("favicon") && !e.includes("404")
  );
  if (realConsoleErrors.length > 0 || pageErrors.length > 0) {
    throw new Error(`Errors logged: ${JSON.stringify({ realConsoleErrors, pageErrors })}`);
  }
  console.log("✔ Zero console errors and page errors during search");

  console.log("\nAll search worker checks passed successfully!");
} finally {
  await browser.close();
}
