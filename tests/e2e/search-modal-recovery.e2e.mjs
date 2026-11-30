/**
 * Worker failure must fall back to main-thread search without deadlocking the modal.
 *
 * Bug (High): on a Worker ERROR message or worker.onerror, the modal only set
 * the error flag while workerRef.current kept the dead Worker. Reopening the
 * modal early-returned on the stale reference, never re-sent INIT, and a
 * single transient failure required a full page reload.
 *
 * Every error path terminates the worker and searches on the main thread;
 * the next open rebuilds a fresh Worker and retries INIT.
 *
 * Failure injection: page.addInitScript replaces window.Worker with a fake
 * whose INIT either posts back an ERROR message (scenario 1) or fires
 * onerror (scenario 2) — deterministic, no network flakiness. Recovery is
 * then verified by restoring a counting wrapper around the real Worker.
 *
 *   node tests/e2e/search-modal-recovery.e2e.mjs   (dev server on :3000)
 */
import { loadPlaywrightOrSkip } from "./_env.mjs";

const BASE = "http://localhost:3000";
const { chromium, chromiumPath } = await loadPlaywrightOrSkip();

const results = [];
function record(name, ok, extra = "") {
  results.push({ name, ok, extra });
  console.log(`${ok ? "✔" : "✖"} ${name}${extra ? ` — ${extra}` : ""}`);
}

const browser = await chromium.launch({ executablePath: chromiumPath, headless: true });

/**
 * Scenario runner: mode "message" → fake worker replies to INIT with
 * {type:"ERROR"}; mode "error-event" → fake worker fires onerror.
 * Both must terminate the fake worker exactly once, search on the main thread,
 * and — after the real Worker is restored — retry it on reopen.
 */
async function scenario(mode) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript((m) => {
    const RealWorker = window.Worker;
    window.__realWorker = RealWorker;
    window.__workerEvents = [];
    window.__installFailingWorker = () => {
      window.__workerEvents = [];
      window.Worker = class {
        constructor() {
          window.__workerEvents.push("construct");
        }
        postMessage(msg) {
          window.__workerEvents.push(`post:${msg && msg.type}`);
          setTimeout(() => {
            if (m === "error-event") {
              if (this.onerror) this.onerror(new ErrorEvent("error", { message: "injected worker crash" }));
            } else if (this.onmessage) {
              this.onmessage({ data: { type: "ERROR", error: "injected init failure" } });
            }
          }, 10);
        }
        terminate() {
          window.__workerEvents.push("terminate");
        }
      };
    };
    window.__restoreRealWorker = () => {
      window.Worker = class extends RealWorker {
        constructor(...args) {
          super(...args);
          window.__workerEvents.push("real-construct");
        }
      };
    };
  }, mode);

  await page.goto(BASE + "/", { waitUntil: "load" });

  // 1. Inject the failing worker, open the modal, type a query.
  await page.evaluate(() => window.__installFailingWorker());
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".search-dialog", { state: "visible" });
  await page.locator(".search-input").fill("lock");

  // 2. A failed Worker must fall back to main-thread search.
  await page.waitForFunction(
    () => !!document.querySelector(".search-count") &&
      document.querySelectorAll(".search-results a.search-result").length > 0,
    { timeout: 20000 },
  );
  const events = await page.evaluate(() => window.__workerEvents);
  record(
    `[${mode}] INIT failure falls back to main-thread results`,
    !(await page.locator(".search-results").textContent()).includes("Search is unavailable right now."),
  );
  record(
    `[${mode}] failed worker is terminated exactly once and the reference dropped`,
    events.filter((e) => e === "terminate").length === 1 && events.includes("post:INIT"),
    JSON.stringify(events),
  );

  // 3. Close the modal, restore the REAL Worker, reopen — this is the
  //    deadlock regression: the old code kept workerRef pointing at the dead
  //    worker, so the reopen never re-sent INIT and results never came back.
  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-dialog", { state: "hidden" });
  await page.evaluate(() => window.__restoreRealWorker());
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".search-dialog", { state: "visible" });
  await page.locator(".search-input").fill("lock");
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".search-results a.search-result").length > 0 &&
      !!document.querySelector(".search-count"),
    { timeout: 20000 },
  );
  const rebuilt = await page.evaluate(() => window.__workerEvents.filter((e) => e === "real-construct").length);
  record(`[${mode}] reopen rebuilds a fresh real Worker (INIT re-sent)`, rebuilt >= 1, `real-construct ×${rebuilt}`);
  const count = (await page.locator(".search-count").textContent()) ?? "";
  record(`[${mode}] search fully recovers after transient failure`, count.includes("matches"), count.trim());

  await context.close();
}

await scenario("message"); // worker ERROR message path
await scenario("error-event"); // worker.onerror path

// A Worker can fail after the dialog has closed. That failure must not start
// an unused main-thread download or suppress the Worker retry on next open.
{
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => {
    const RealWorker = window.Worker;
    window.__realWorkerStarts = 0;
    window.Worker = class {
      constructor() { window.__lateWorker = this; }
      postMessage() {}
      terminate() {}
    };
    window.__restoreRealWorker = () => {
      window.Worker = class extends RealWorker {
        constructor(...args) {
          super(...args);
          window.__realWorkerStarts++;
        }
      };
    };
  });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".search-dialog", { state: "visible" });
  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-dialog", { state: "hidden" });
  await page.evaluate(() => {
    window.__lateWorker.onerror?.(new ErrorEvent("error", { message: "late failure" }));
    window.__restoreRealWorker();
  });
  await page.keyboard.press("Control+k");
  await page.locator(".search-input").fill("lock");
  await page.waitForFunction(() => !!document.querySelector(".search-count"));
  record(
    "late Worker failure after close still retries Worker on reopen",
    (await page.evaluate(() => window.__realWorkerStarts)) === 1,
  );
  await context.close();
}

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} e2e assertions passed`);
if (failed.length) {
  console.error("FAILED:", failed.map((f) => f.name).join(" | "));
  process.exit(1);
}
