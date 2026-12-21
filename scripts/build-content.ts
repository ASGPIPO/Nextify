/**
 * Build-time content data generator (pre-parsing + pre-rendering).
 *
 * Why it exists: Cloudflare Workers runtime lacks Node filesystem and cannot run the markdown
 * rendering pipeline — shiki requires WebAssembly (oniguruma), which workerd forbids dynamically instantiating.
 * Therefore, this script runs on the build machine (Node environment, fs/Wasm/DOM available) to
 * pre-parse and pre-render all posts + the home page _index.md into static TS data modules.
 * The runtime worker only imports it, handles the auth gate, and serves HTML.
 *
 * Reuses existing pure functions in lib/ (parseFrontmatter / fileToSlug / renderMarkdown[WithMeta]),
 * with zero logic duplication. Triggered by: npm prebuild/predev, and explicitly via build:cf.
 */
import fs from "node:fs/promises";
import type { Dirent } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { parseFrontmatter, splitFrontmatter } from "../lib/frontmatter";
import { fileToSlug } from "../lib/frontmatter/slug";
import { validatePostSlugs } from "../lib/content-build/slugify";
import { renderMarkdownWithMeta } from "../lib/content-build/mdx";
import type { SearchSection } from "../lib/content-build/mdx";
import type { RawPost } from "../lib/content-types";
import { isPublic } from "../lib/content-types";
import sharp from "sharp";
import MiniSearch from "minisearch";
import { searchOptions } from "../lib/search/index-options";
import { BASE_PATH } from "../lib/routes";
import { archivePageParams } from "../lib/pagination";
import { collectTaxonomyTerms } from "../lib/taxonomy";
import { getPostModifiedAt } from "./post-modified";

const POSTS_DIR = path.join(process.cwd(), "content", "posts");
const INDEX_MD_PATH = path.join(process.cwd(), "content", "_index.md");
const CONTENT_PICS_DIR = path.join(process.cwd(), "content", "pics");
const PUBLIC_PICS_DIR = path.join(process.cwd(), "public", "pics");
const OUT_DIR = path.join(process.cwd(), ".content-cache");
const OUT_FILE = path.join(OUT_DIR, "posts-data.ts");

async function walkMd(dir: string): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (e) {
    // Tolerate a missing content dir (e.g. an empty template checkout).
    if (e instanceof Error && (e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const files = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walkMd(full);
      if (entry.isFile() && entry.name.endsWith(".md")) return [full];
      return [];
    }),
  );
  return files.flat();
}

async function walkFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walkFiles(full);
      if (entry.isFile()) return [full];
      return [];
    })
  );
  return files.flat();
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      await fn(items[i]);
    }
  });
  await Promise.all(workers);
}

// Image pipeline concurrency. AVIF encoding is CPU-bound; serializing it is the
// bottleneck on image-heavy blogs. Tunable via env, defaults to 4.
const IMAGE_CONCURRENCY = Math.max(
  1,
  Number(process.env.IMAGE_BUILD_CONCURRENCY) || 4,
);

// Formats to convert to avif
const CONVERTIBLE_EXTS = new Set([".png", ".jpg", ".jpeg"]);

// Manual escape hatch: bump to force a full MD cache bust even when the tracked
// pipeline sources below are unchanged (e.g. an npm dependency upgrade changed
// rendering). Pipeline source edits are picked up automatically via the digest.
const MD_CACHE_VERSION = "3";

// Render pipeline sources whose content is folded into the MD cache key: editing
// any of them changes the rendered HTML, so stale cached HTML must be busted
// automatically instead of relying on a manual MD_CACHE_VERSION bump.
// Mirrors the import graph of lib/content-build/mdx.ts (the pipeline + every custom plugin it
// wires in); type-only imports are excluded — they cannot change runtime output.
const MD_PIPELINE_SOURCES = [
  "lib/format.ts",
  "lib/routes.ts",
  "lib/content-build/mdx.ts",
  "lib/content-build/obsidian-images.ts",
  "lib/content-build/rehype-code-copy.ts",
  "lib/content-build/rehype/a11y.ts",
  "lib/content-build/rehype/chinese-strong.ts",
  "lib/content-build/rehype/html-chart.ts",
  "lib/content-build/rehype/mermaid.ts",
  "lib/content-build/rehype/shiki.ts",
  "lib/content-build/rehype/wrap-tables.ts",
] as const;

// Memoized per process: the source files are read and hashed at most once, never
// per post. Rejections are not cached, so a transient read failure can be retried.
let pipelineDigestPromise: Promise<string> | null = null;

/**
 * sha256 over the concatenated (path, content) of MD_PIPELINE_SOURCES.
 */
function pipelineSourceDigest(): Promise<string> {
  pipelineDigestPromise ??= (async () => {
    const hash = crypto.createHash("sha256");
    for (const rel of MD_PIPELINE_SOURCES) {
      hash.update(rel);
      hash.update(await fs.readFile(path.join(process.cwd(), rel)));
    }
    return hash.digest("hex").substring(0, 16);
  })();
  return pipelineDigestPromise;
}

/**
 * Process and hash images for production.
 */
async function hashAndCopyImages(): Promise<Map<string, string>> {
  const imageMap = new Map<string, string>();
  await fs.mkdir(PUBLIC_PICS_DIR, { recursive: true });
  const validOutputFiles = new Set<string>();

  let converted = 0;
  let cached = 0;
  let fallback = 0;

  try {
    const files = await walkFiles(CONTENT_PICS_DIR);
    // imageMap / validOutputFiles / counters are safe under concurrency:
    // JS is single-threaded, so the synchronous ops between awaits are atomic.
    await runWithConcurrency(files, IMAGE_CONCURRENCY, async (fullPath) => {
      const buf = await fs.readFile(fullPath);
      const hash = crypto.createHash("sha256").update(buf).digest("hex").substring(0, 16);
      const ext = path.extname(fullPath).toLowerCase();

      let outExt = ext;
      if (CONVERTIBLE_EXTS.has(ext)) outExt = ".avif";
      let newName = `${hash}${outExt}`;
      let destPath = path.join(PUBLIC_PICS_DIR, newName);

      let exists = false;
      try {
        await fs.access(destPath);
        exists = true;
      } catch {}

      if (exists) {
        cached++;
        validOutputFiles.add(newName);
      } else {
        let outBuf: Uint8Array = buf;
        if (CONVERTIBLE_EXTS.has(ext)) {
          try {
            outBuf = await sharp(buf).avif({ effort: 4 }).toBuffer();
            converted++;
          } catch {
            // Fallback to raw copy on failure
            outBuf = buf;
            outExt = ext;
            newName = `${hash}${ext}`;
            destPath = path.join(PUBLIC_PICS_DIR, newName);
            fallback++;
          }
        } else {
          fallback++;
        }
        await fs.writeFile(destPath, outBuf);
        validOutputFiles.add(newName);
      }

      const relPath = path.relative(CONTENT_PICS_DIR, fullPath);
      // Normalize path separators
      const normalizedRelPath = relPath.split(path.sep).join('/');
      imageMap.set(`pics/${normalizedRelPath}`, `pics/${newName}`);
    });

    // Cleanup orphan files
    const existingFiles = await fs.readdir(PUBLIC_PICS_DIR);
    for (const f of existingFiles) {
      if (!validOutputFiles.has(f)) {
        await fs.rm(path.join(PUBLIC_PICS_DIR, f), { force: true });
      }
    }
  } catch (e) {
    if (e instanceof Error && "code" in e && (e as NodeJS.ErrnoException).code === "ENOENT") {
      // ignore
    } else {
      throw e;
    }
  }
  console.log(
    `[build-content] images: ${converted} converted to avif, ${cached} cached, ${fallback} copied as-is`
  );
  return imageMap;
}

async function main() {
  const imageMap = await hashAndCopyImages();
  // Fold the image map (and a version tag) into the MD cache key: the rendered
  // HTML bakes in image filenames, so an image-only edit must bust the cache.
  const imageMapDigest = crypto
    .createHash("sha256")
    .update(JSON.stringify([...imageMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))))
    .digest("hex")
    .substring(0, 16);
  // Pipeline source digest: computed once here, reused by every post's cache key.
  const pipelineDigest = await pipelineSourceDigest();
  const files = (await walkMd(POSTS_DIR)).map((absolutePath) => {
    const rel = path.relative(POSTS_DIR, absolutePath).split(path.sep).join("/");
    return { absolutePath, rel, file: `content/posts/${rel}`, slug: fileToSlug(rel) };
  });
  validatePostSlugs(files);

  // Per-post section text for the search index. Kept out of RawPost so it never reaches
  // the runtime bundle (posts-data.ts).
  const sectionsBySlug = new Map<string, SearchSection[]>();
  const unresolvedImagesBySlug = new Map<string, string[]>();

  const MD_CACHE_DIR = path.join(OUT_DIR, "md");
  await fs.mkdir(MD_CACHE_DIR, { recursive: true });

  const CONCURRENCY = Math.max(
    1,
    Number(process.env.CONTENT_BUILD_CONCURRENCY) || 4,
  );

  const posts: RawPost[] = [];

  await runWithConcurrency(files, CONCURRENCY, async ({ absolutePath, rel, file, slug }) => {
    const raw = await fs.readFile(absolutePath, "utf8");
    
    const cacheKey = crypto
      .createHash("sha256")
      .update(raw + imageMapDigest + pipelineDigest + BASE_PATH + MD_CACHE_VERSION)
      .digest("hex")
      .substring(0, 16);
    const cachePath = path.join(MD_CACHE_DIR, `${cacheKey}.json`);

    let frontmatter;
    let content: string;
    try {
      ({ frontmatter, content } = parseFrontmatter(
        raw,
        path.basename(rel, path.extname(rel)),
      ));
    } catch (e) {
      // Handle invalid frontmatter
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`Frontmatter validation failed [${rel}]: ${msg}`);
    }

    let rendered: Awaited<ReturnType<typeof renderMarkdownWithMeta>>;
    try {
      rendered = JSON.parse(await fs.readFile(cachePath, "utf8"));
    } catch {
      rendered = await renderMarkdownWithMeta(content, imageMap);
      await fs.writeFile(cachePath, JSON.stringify(rendered), "utf8");
    }
    const { html, toc, sections, words, hasMath, hasCharts, hasUi, unresolvedImages } = rendered;

    // Sections feed the search index only (not serialized into posts-data.ts).
    sectionsBySlug.set(slug, sections);
    if (unresolvedImages.length) unresolvedImagesBySlug.set(slug, unresolvedImages);
    // Warn on unexpanded obsidian links
    if (html.includes("![" + "[")) {
      console.warn(
        `[build-content] ⚠ ${rel}: Unexpanded obsidian link ![[ detected`,
      );
    }
    
    posts.push({
      slug,
      slugSegments: slug.split("/"),
      path: file,
      frontmatter,
      modifiedAt: await getPostModifiedAt(absolutePath),
      words,
      hasMath,
      hasCharts,
      hasUi,
      toc,
      html,
    });
  });

  // Sort by date desc
  posts.sort((a, b) => {
    const timeA = new Date(a.frontmatter.date).getTime();
    const timeB = new Date(b.frontmatter.date).getTime();
    if (timeB !== timeA) return timeB - timeA;
    return a.slug.localeCompare(b.slug);
  });

  // Filter out private/draft posts
  const publicPosts = posts.filter(p => isPublic(p.frontmatter));
  publicPosts.forEach((post, i) => {
    post.prev = publicPosts[i + 1] 
      ? { slug: publicPosts[i + 1].slug, title: publicPosts[i + 1].frontmatter.title } 
      : null;
    post.next = publicPosts[i - 1] 
      ? { slug: publicPosts[i - 1].slug, title: publicPosts[i - 1].frontmatter.title } 
      : null;
  });

  let indexMd = "";
  try {
    indexMd = await fs.readFile(INDEX_MD_PATH, "utf8");
  } catch (e) {
    // Tolerate a missing _index.md (e.g. an empty template checkout).
    if (e instanceof Error && (e as NodeJS.ErrnoException).code === "ENOENT") {
      console.warn(
        `[build-content] ${path.relative(process.cwd(), INDEX_MD_PATH)} not found; emitting empty index`,
      );
    } else {
      throw e;
    }
  }
  const parsedIndex = splitFrontmatter(indexMd);
  const [topMd, bottomMd] = parsedIndex.content.split("_RECENT_POSTS_PLACEHOLDER_");
  const top = await renderMarkdownWithMeta(topMd, imageMap);
  const bottom = bottomMd ? await renderMarkdownWithMeta(bottomMd, imageMap) : null;
  const indexRel = path.relative(process.cwd(), INDEX_MD_PATH);
  const imageRefs = (published: boolean) =>
    posts
      .filter((post) => isPublic(post.frontmatter) === published)
      .flatMap((post) => (unresolvedImagesBySlug.get(post.slug) ?? []).map((src) => `${post.path}: ${src}`));
  const unpublishedRefs = imageRefs(false);
  if (unpublishedRefs.length) {
    console.warn(
      `[build-content] ⚠ unresolved image references in unpublished posts:\n${unpublishedRefs.map((ref) => `  ${ref}`).join("\n")}`,
    );
  }
  const brokenImages = [
    ...imageRefs(true),
    ...[...top.unresolvedImages, ...(bottom?.unresolvedImages ?? [])].map((src) => `${indexRel}: ${src}`),
  ];
  if (brokenImages.length) {
    throw new Error(`Unresolved image references:\n${brokenImages.map((ref) => `  ${ref}`).join("\n")}`);
  }
  const indexModifiedAt = await getPostModifiedAt(INDEX_MD_PATH);

  await fs.mkdir(OUT_DIR, { recursive: true });

  const uiAssets = await Promise.all(["base.css", "charts.css", "base.js", "charts.js", "widgets.js"].map(async file => {
    const text = await fs.readFile(path.join("public", "article-ui", file), "utf8");
    const tag = file.endsWith(".css") ? "style" : "script";
    return `<${tag}>${text}</${tag}>`;
  }));

  const output = `// AUTO-GENERATED
// Pre-rendered content data.
import type { RawPost } from "../lib/content-types";

export const ARTICLE_UI = ${JSON.stringify(uiAssets.join("\n"))};

export const POSTS: RawPost[] = ${JSON.stringify(posts)};

export const INDEX_TOP_HTML: string = ${JSON.stringify(top.html)};
export const INDEX_BOTTOM_HTML: string = ${JSON.stringify(bottom?.html ?? "")};

export const INDEX_FRONTMATTER = ${JSON.stringify(parsedIndex.data)};

export const INDEX_MODIFIED_AT: string | undefined = ${JSON.stringify(indexModifiedAt)};
`;

  await fs.writeFile(OUT_FILE, output, "utf8");
  // Per-section search index: one doc per section so a body hit deep-links to its heading,
  // and the whole article is indexed (no 2000-char truncation). Anchors come straight from
  // the rendered tree, so they always match a real element id in the served HTML.
  const searchIndex: Array<{
    id: string; slug: string; anchor: string; title: string; pageTitle: string; heading: string; excerpt: string; body: string; tags: string[];
  }> = [];
  for (const p of publicPosts) {
    const sections = sectionsBySlug.get(p.slug) ?? [];
    const intro = sections[0]; // collectMeta always emits a leading intro section (anchor="")
    const tags = p.frontmatter.tags || [];
    // Intro section: the only doc carrying the searchable article `title`, plus tags + description.
    // Jumps to the article top. Tags live only here so a tag search returns one doc per article.
    searchIndex.push({
      id: p.slug,
      slug: p.slug,
      anchor: "",
      title: p.frontmatter.title,
      pageTitle: p.frontmatter.title,
      heading: "",
      excerpt: p.frontmatter.description || intro?.text.substring(0, 200) || "",
      body: intro?.text ?? "",
      tags,
    });
    // Each heading section: `title` is "" (so an article-title query does NOT match every section),
    // `pageTitle` carries the article title for display, `heading` is the section heading
    // (searchable + shown as the "›" qualifier). Jumps to its anchor.
    for (const s of sections) {
      if (!s.anchor) continue; // intro handled above
      searchIndex.push({
        id: `${p.slug}#${s.anchor}`,
        slug: p.slug,
        anchor: s.anchor,
        title: "",
        pageTitle: p.frontmatter.title,
        heading: s.headingText,
        excerpt: s.text.substring(0, 160),
        body: s.text,
        tags: [],
      });
    }
  }

  // Build search index
  const idx = new MiniSearch(searchOptions);
  idx.addAll(searchIndex);

  // Export search index
  await fs.writeFile(path.join(process.cwd(), 'public', 'search-index.json'), JSON.stringify(idx), 'utf8');

  const publicMeta = publicPosts.map((p) => ({
    date: p.frontmatter.date,
    tags: p.frontmatter.tags,
    categories: p.frontmatter.categories,
  }));
  const categoryTerms = collectTaxonomyTerms(publicMeta, "categories");
  const tagTerms = collectTaxonomyTerms(publicMeta, "tags");
  await fs.writeFile(
    path.join(OUT_DIR, "pages-manifest.json"),
    JSON.stringify({
      hasPosts: publicPosts.length > 0,
      hasPaginatedPosts: archivePageParams(publicPosts.length).length > 0,
      hasCategories: categoryTerms.length > 0,
      hasPaginatedCategories: categoryTerms.some((t) => archivePageParams(t.count).length > 0),
      hasTags: tagTerms.length > 0,
      hasPaginatedTags: tagTerms.some((t) => archivePageParams(t.count).length > 0),
    }),
    "utf8",
  );

  console.log(
    `[build-content] wrote ${posts.length} posts (pre-rendered) + index → ${path.relative(
      process.cwd(),
      OUT_FILE,
    )} and search-index.json`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
