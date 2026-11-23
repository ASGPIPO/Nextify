/** Resolve optional Playwright tooling without machine-specific paths. */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

function installedPlaywright() {
  try {
    return require.resolve("playwright");
  } catch {
    return null;
  }
}

/** Environment paths override the locally installed Playwright package. */
export function resolveE2eEnv(env = process.env, defaults = {}) {
  const modulePath = env.PLAYWRIGHT_MODULE || defaults.moduleDefault || installedPlaywright();
  const chromiumPath = env.PLAYWRIGHT_CHROMIUM || defaults.chromiumDefault || null;
  return {
    modulePath,
    moduleFromEnv: Boolean(env.PLAYWRIGHT_MODULE),
    chromiumPath,
    chromiumFromEnv: Boolean(env.PLAYWRIGHT_CHROMIUM),
  };
}

/** Skip missing optional local tooling; fail for broken explicit overrides. */
export async function loadPlaywrightOrSkip(opts = {}) {
  const env = resolveE2eEnv(opts.env ?? process.env, opts.defaults ?? {});
  if (!env.modulePath || !existsSync(env.modulePath)) {
    const message = `Playwright module not found${env.modulePath ? `: ${env.modulePath}` : ""}`;
    if (env.moduleFromEnv) {
      console.error(`✖ e2e aborted — ${message}`);
      process.exit(1);
    }
    console.log(`ℹ e2e skipped: ${message}. Install playwright or set PLAYWRIGHT_MODULE.`);
    process.exit(0);
  }

  const mod = await import(pathToFileURL(env.modulePath).href);
  const chromium = mod.chromium ?? mod.default?.chromium;
  if (!chromium || typeof chromium.executablePath !== "function") {
    console.error(`✖ e2e aborted — Playwright module has no chromium export: ${env.modulePath}`);
    process.exit(1);
  }
  const chromiumPath = env.chromiumPath || chromium.executablePath();
  if (!chromiumPath || !existsSync(chromiumPath)) {
    const message = `chromium executable not found${chromiumPath ? `: ${chromiumPath}` : ""}`;
    if (env.chromiumFromEnv) {
      console.error(`✖ e2e aborted — ${message}`);
      process.exit(1);
    }
    console.log(`ℹ e2e skipped: ${message}. Install Playwright Chromium or set PLAYWRIGHT_CHROMIUM.`);
    process.exit(0);
  }
  return { chromium, modulePath: env.modulePath, chromiumPath };
}
