/**
 * Test fixture for tests/e2e-env.test.ts (fix 4): exercises _env.mjs's
 * loadPlaywrightOrSkip in a subprocess. NOT part of npm test directly —
 * only spawned with controlled env/argv by the test file.
 *
 *   node tests/e2e/_env.probe.mjs [--fake-defaults]
 */
import { loadPlaywrightOrSkip } from "./_env.mjs";

const fakeDefaults = process.argv.includes("--fake-defaults");
const env = await loadPlaywrightOrSkip(
  fakeDefaults
    ? {
        defaults: {
          moduleDefault: new URL("./missing-playwright.mjs", import.meta.url).pathname,
          chromiumDefault: new URL("./missing-chromium", import.meta.url).pathname,
        },
      }
    : {},
);
// Reaching this line means loadPlaywrightOrSkip resolved real, existing paths.
if (env?.chromium) console.log("PROBE_PLAYWRIGHT_OK " + env.chromiumPath);
