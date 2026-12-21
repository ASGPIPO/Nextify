import { loadPlaywrightOrSkip } from "./_env.mjs";
import { openSearch } from "./_search.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const { chromium, chromiumPath } = await loadPlaywrightOrSkip();
const browser = await chromium.launch({ executablePath: chromiumPath, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

const results = [];
function record(name, ok, extra = "") {
  results.push({ name, ok, extra });
  console.log(`${ok ? "✔" : "✖"} ${name}${extra ? ` — ${extra}` : ""}`);
}
const dialogVisible = () => page.locator(".search-dialog").isVisible();

try {
  await page.goto(BASE, { waitUntil: "load" });
  await openSearch(page);
  const input = page.locator(".search-input");
  await input.fill("lock");
  await page.waitForFunction(
    () => document.querySelectorAll(".search-results a.search-result").length > 0,
  );

  const inputBox = await input.boundingBox();
  const dialogBox = await page.locator(".search-dialog").boundingBox();
  await page.mouse.move(inputBox.x + 4, inputBox.y + inputBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(dialogBox.x - 80, dialogBox.y + dialogBox.height + 80, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  record("releasing a text-selection drag over the backdrop keeps the modal open", await dialogVisible());
  record("the query survives the drag", (await input.inputValue()) === "lock");

  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, keyCode: 229, bubbles: true }));
  });
  await page.waitForTimeout(200);
  record("Escape that dismisses an IME candidate keeps the modal open", await dialogVisible());

  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-dialog", { state: "hidden" });
  record("a real Escape closes the modal", !(await dialogVisible()));

  await openSearch(page);
  await page.mouse.click(4, 4);
  await page.waitForSelector(".search-dialog", { state: "hidden" });
  record("pressing on the backdrop itself closes the modal", !(await dialogVisible()));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} e2e assertions passed`);
if (failed.length) {
  console.error("FAILED:", failed.map((f) => f.name).join(" | "));
  process.exit(1);
}
