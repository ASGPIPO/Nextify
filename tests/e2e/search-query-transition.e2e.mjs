/** A new query hides the previous rows while the Worker prepares fresh results. */
import assert from "node:assert/strict";
import { loadPlaywrightOrSkip } from "./_env.mjs";

const base = process.argv[2] ?? "http://localhost:3000";
const { chromium, chromiumPath } = await loadPlaywrightOrSkip();
const browser = await chromium.launch({ executablePath: chromiumPath, headless: true });

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage(message) {
        if (message.type === "INIT") {
          queueMicrotask(() => this.onmessage?.({ data: { type: "READY" } }));
          return;
        }
        const many = message.query === "many";
        const results = Array.from({ length: many ? 25 : 1 }, (_, i) => ({
          slug: `result-${i}`,
          pageTitle: `Result ${i}`,
          terms: [message.query],
        }));
        const reply = () => this.onmessage?.({
          data: { type: "RESULT", id: message.id, results },
        });
        if (many) queueMicrotask(reply);
        else window.releaseSearchResult = reply;
      }

      terminate() {}
    };
  });

  await page.goto(base);
  // The hotkey listener is attached on hydration, and a press before that is
  // silently lost. The theme icon renders only after mount, so it marks the
  // point where the first Ctrl+K is guaranteed to be heard.
  await page.locator(".dark-mode-toggle svg").waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByRole("textbox", { name: "Search posts" });
  const results = page.locator(".search-results");
  const more = results.getByRole("button", { name: /^Show more/ });
  await input.fill("many");
  await more.waitFor();

  await input.fill("single");
  await results.getByText("Searching…").waitFor();
  assert.equal(await more.count(), 0, "the previous query's Show more button is gone");
  assert.equal(await results.getByRole("link").count(), 0, "the previous query's links are gone");

  await page.waitForFunction(() => typeof window.releaseSearchResult === "function");
  await page.evaluate(() => window.releaseSearchResult());
  await results.getByText(/1 article$/).waitFor();
  assert.equal(await results.getByRole("link").count(), 1);
  console.log("✔ Only the current query controls the result list and expansion");
} finally {
  await browser.close();
}
