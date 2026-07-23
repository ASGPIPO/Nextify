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
import path from "node:path";
import crypto from "node:crypto";
import { parseFrontmatter } from "../lib/frontmatter";
import { fileToSlug } from "../lib/slugify";
import { renderMarkdown, renderMarkdownWithMeta } from "../lib/mdx";
import type { SearchSection } from "../lib/mdx";
import { countWords } from "../lib/format";
import matter from "gray-matter";
import sharp from "sharp";
import MiniSearch from "minisearch";
import { searchOptions } from "../lib/search-utils";

const POSTS_DIR = path.join(process.cwd(), "content", "posts");
const INDEX_MD_PATH = path.join(process.cwd(), "content", "_index.md");
const CONTENT_PICS_DIR = path.join(process.cwd(), "content", "pics");
const PUBLIC_PICS_DIR = path.join(process.cwd(), "public", "pics");
const OUT_DIR = path.join(process.cwd(), ".content-cache");
const OUT_FILE = path.join(OUT_DIR, "posts-data.ts");

async function walkMd(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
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

// Formats to convert to webp
const CONVERTIBLE_EXTS = new Set([".png", ".jpg", ".jpeg"]);

/**
 * Process and hash images for production.
 */
async function hashAndCopyImages(): Promise<Map<string, string>> {
  const imageMap = new Map<string, string>();
  await fs.rm(PUBLIC_PICS_DIR, { recursive: true, force: true });
  await fs.mkdir(PUBLIC_PICS_DIR, { recursive: true });

  let converted = 0;
  try {
    const files = await walkFiles(CONTENT_PICS_DIR);
    for (const fullPath of files) {
      const buf = await fs.readFile(fullPath);
      const hash = crypto.createHash("sha256").update(buf).digest("hex").substring(0, 16);
      const ext = path.extname(fullPath).toLowerCase();

      let outBuf: Uint8Array = buf;
      let outExt = ext;
      if (CONVERTIBLE_EXTS.has(ext)) {
        try {
          outBuf = await sharp(buf).webp({ quality: 82 }).toBuffer();
          outExt = ".webp";
          converted++;
        } catch {
          // Fallback to raw copy on failure
          outBuf = buf;
          outExt = ext;
        }
      }
      const newName = `${hash}${outExt}`;
      await fs.writeFile(path.join(PUBLIC_PICS_DIR, newName), outBuf);

      const relPath = path.relative(CONTENT_PICS_DIR, fullPath);
      // Normalize path separators
      const normalizedRelPath = relPath.split(path.sep).join('/');
      imageMap.set(`pics/${normalizedRelPath}`, `pics/${newName}`);
    }
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
  console.log(
    `[build-content] images: ${converted} png/jpeg → webp, ${imageMap.size - converted} copied as-is`,
  );
  return imageMap;
}

async function main() {
  const imageMap = await hashAndCopyImages();
  const files = await walkMd(POSTS_DIR);

  // Per-post section text for the search index. Kept out of RawPost so it never reaches
  // the runtime bundle (posts-data.ts).
  const sectionsBySlug = new Map<string, SearchSection[]>();

  const posts = await Promise.all(
    files.map(async (file) => {
      const rel = path.relative(POSTS_DIR, file);
      const raw = await fs.readFile(file, "utf8");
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
      const slug = fileToSlug(rel);
      const { html, toc, sections } = await renderMarkdownWithMeta(content, imageMap);
      // Sections feed the search index only (not serialized into posts-data.ts).
      sectionsBySlug.set(slug, sections);
      // Warn on unexpanded obsidian links
      if (html.includes("![" + "[")) {
        console.warn(
          `[build-content] ⚠ ${rel}: Unexpanded obsidian link ![[ detected`,
        );
      }
      return {
        slug,
        slugSegments: slug.split("/"),
        frontmatter,
        // Pre-calculate word count
        words: countWords(content),
        hasMath: content.includes("$") || content.includes("\\begin{"),
        toc,
        html,
      };
    }),
  );

  // Sort by date desc
  posts.sort((a, b) => {
    const timeA = new Date(a.frontmatter.date).getTime();
    const timeB = new Date(b.frontmatter.date).getTime();
    if (timeB !== timeA) return timeB - timeA;
    return a.slug.localeCompare(b.slug);
  });

  // Filter out private/draft posts
  const publicPosts = posts.filter(p => !p.frontmatter.isPrivate && !p.frontmatter.isDraft);
  publicPosts.forEach((post, i) => {
    (post as any).prev = publicPosts[i + 1] 
      ? { slug: publicPosts[i + 1].slug, title: publicPosts[i + 1].frontmatter.title } 
      : null;
    (post as any).next = publicPosts[i - 1] 
      ? { slug: publicPosts[i - 1].slug, title: publicPosts[i - 1].frontmatter.title } 
      : null;
  });


  const indexMd = await fs.readFile(INDEX_MD_PATH, "utf8");
  const parsedIndex = matter(indexMd);
  const [topMd, bottomMd] = parsedIndex.content.split("_RECENT_POSTS_PLACEHOLDER_");
  const topHtml = await renderMarkdown(topMd, imageMap);
  const bottomHtml = bottomMd ? await renderMarkdown(bottomMd, imageMap) : "";

  await fs.mkdir(OUT_DIR, { recursive: true });

  const output = `// AUTO-GENERATED
// Pre-rendered content data.
import type { Frontmatter } from "../lib/frontmatter";
import type { TocItem } from "../lib/toc";

export interface PostNav {
  slug: string;
  title: string;
}

export interface RawPost {
  slug: string;
  slugSegments: string[];
  frontmatter: Frontmatter;
  words: number;
  hasMath: boolean;
  toc: TocItem[];
  html: string;
  prev?: PostNav | null;
  next?: PostNav | null;
}

export const POSTS: RawPost[] = ${JSON.stringify(posts)};

export const INDEX_TOP_HTML: string = ${JSON.stringify(topHtml)};
export const INDEX_BOTTOM_HTML: string = ${JSON.stringify(bottomHtml)};

export const INDEX_FRONTMATTER = ${JSON.stringify(parsedIndex.data)};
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
