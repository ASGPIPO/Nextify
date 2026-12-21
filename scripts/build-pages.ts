/**
 * Static export build script for GitHub Pages (`npm run build:pages`).
 *
 * Temporarily moves server-only routes (`app/admin`, `app/api`, `app/auth`)
 * and dynamic routes whose `generateStaticParams()` would be empty (which
 * Next.js rejects under `output: "export"`) outside `app/` while running
 * `next build` with `STATIC_EXPORT=1`, then restores them unconditionally and
 * writes `out/.nojekyll`.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const APP_DIR = path.join(ROOT, "app");
const OUT_DIR = path.join(ROOT, "out");
const CACHE_DIR = path.join(ROOT, ".content-cache");

interface PagesManifest {
  hasPosts: boolean;
  hasPaginatedPosts: boolean;
  hasCategories: boolean;
  hasPaginatedCategories: boolean;
  hasTags: boolean;
  hasPaginatedTags: boolean;
}

function run(cmd: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(cmd, args, {
    cwd: ROOT,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${cmd} ${args.join(" ")}`);
  }
}

function main() {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    STATIC_EXPORT: "1",
  };

  run("npx", ["tsx", "scripts/build-content.ts"], env);

  const manifest = JSON.parse(
    fs.readFileSync(path.join(CACHE_DIR, "pages-manifest.json"), "utf8"),
  ) as PagesManifest;

  const routesToStash: string[] = ["admin", "api", "auth"];
  if (!manifest.hasPosts) {
    routesToStash.push("posts/[...slug]");
  }
  if (!manifest.hasPaginatedPosts) {
    routesToStash.push("posts/page");
  }
  if (!manifest.hasCategories) {
    routesToStash.push("categories/[category]");
  } else if (!manifest.hasPaginatedCategories) {
    routesToStash.push("categories/[category]/page");
  }
  if (!manifest.hasTags) {
    routesToStash.push("tags/[tag]");
  } else if (!manifest.hasPaginatedTags) {
    routesToStash.push("tags/[tag]/page");
  }

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const stashDir = fs.mkdtempSync(path.join(CACHE_DIR, "pages-stash-"));
  const moved: Array<{ from: string; to: string }> = [];

  const restore = () => {
    for (const { from, to } of moved.reverse()) {
      if (fs.existsSync(to) && !fs.existsSync(from)) {
        fs.renameSync(to, from);
      }
    }
    fs.rmSync(stashDir, { recursive: true, force: true });
  };

  const onSignal = (signal: NodeJS.Signals) => {
    restore();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  try {
    for (const rel of routesToStash) {
      const from = path.join(APP_DIR, rel);
      const to = path.join(stashDir, rel.replaceAll("/", "__"));
      if (fs.existsSync(from)) {
        fs.renameSync(from, to);
        moved.push({ from, to });
      }
    }

    // Clear stale Next.js generated types and previous static export output.
    fs.rmSync(path.join(ROOT, ".next", "types"), { recursive: true, force: true });
    fs.rmSync(path.join(ROOT, ".next", "dev"), { recursive: true, force: true });
    fs.rmSync(OUT_DIR, { recursive: true, force: true });

    run("npx", ["next", "build"], env);

    // Prevent GitHub Pages Jekyll from ignoring `/_next/` assets.
    fs.writeFileSync(path.join(OUT_DIR, ".nojekyll"), "", "utf8");
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    restore();
  }
}

main();
