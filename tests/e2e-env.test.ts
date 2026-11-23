import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(fileURLToPath(import.meta.url), "../..");
const probe = path.join(repoRoot, "tests", "e2e", "_env.probe.mjs");
const fixtureDir = mkdtempSync(path.join(os.tmpdir(), "blog-e2e-env-"));
const fakeModule = path.join(fixtureDir, "playwright.mjs");
const fakeCjsModule = path.join(fixtureDir, "playwright.cjs");
writeFileSync(fakeModule, `export const chromium = { executablePath: () => ${JSON.stringify(process.execPath)} };`);
writeFileSync(fakeCjsModule, `const playwright = { chromium: { executablePath: () => ${JSON.stringify(process.execPath)} } }; module.exports = playwright;`);
process.on("exit", () => rmSync(fixtureDir, { recursive: true, force: true }));

function runProbe(args: string[] = [], envOverrides: Record<string, string> = {}) {
  return spawnSync(process.execPath, [probe, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, ...envOverrides },
  });
}

test("missing optional Playwright installation skips with a clear notice", () => {
  const res = runProbe(["--fake-defaults"], {
    PLAYWRIGHT_MODULE: "",
    PLAYWRIGHT_CHROMIUM: "",
  });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /e2e skipped.*Playwright module not found/i);
});

test("an invalid Playwright module override fails", () => {
  const res = runProbe([], { PLAYWRIGHT_MODULE: path.join(fixtureDir, "missing.mjs") });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /Playwright module not found/);
});

test("an invalid Chromium override fails", () => {
  const res = runProbe([], {
    PLAYWRIGHT_MODULE: fakeModule,
    PLAYWRIGHT_CHROMIUM: path.join(fixtureDir, "missing-chrome"),
  });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /chromium executable not found/);
});

test("Playwright derives its browser path from the installed module", () => {
  const res = runProbe([], { PLAYWRIGHT_MODULE: fakeModule, PLAYWRIGHT_CHROMIUM: "" });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /PROBE_PLAYWRIGHT_OK/);
  assert.match(res.stdout, new RegExp(process.execPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("explicit module and Chromium paths still work", () => {
  const res = runProbe([], { PLAYWRIGHT_MODULE: fakeModule, PLAYWRIGHT_CHROMIUM: process.execPath });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /PROBE_PLAYWRIGHT_OK/);
});

test("CommonJS Playwright entrypoint exposes chromium through the default export", () => {
  const res = runProbe([], { PLAYWRIGHT_MODULE: fakeCjsModule, PLAYWRIGHT_CHROMIUM: "" });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /PROBE_PLAYWRIGHT_OK/);
});
