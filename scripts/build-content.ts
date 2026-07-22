/**
 * 构建期内容数据生成器(预解析 + 预渲染)。
 *
 * 为什么存在:Cloudflare Workers 运行时既无 Node 文件系统,也不能跑 markdown
 * 渲染管线——shiki 需要 WebAssembly(oniguruma),workerd 禁止其动态实例化。
 * 所以本脚本在构建机(Node 环境,fs/Wasm/DOM 都可用)把所有博文 + 首页 _index.md
 * 预解析并预渲染成静态 TS 数据模块,运行期 worker 只 import、只做鉴权门 + 吐 HTML。
 *
 * 复用 lib/ 既有纯函数(parseFrontmatter / fileToSlug / extractToc / renderMarkdown),
 * 零逻辑重复。触发:npm prebuild/predev,以及 build:cf 显式调用。
 */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { parseFrontmatter } from "../lib/frontmatter";
import { fileToSlug } from "../lib/slugify";
import { extractToc } from "../lib/toc";
import { renderMarkdown } from "../lib/mdx";
import { countWords } from "../lib/format";
import matter from "gray-matter";
import sharp from "sharp";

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

// 构建期转 webp 的源格式(PNG/JPEG 有损压缩收益大;webp/avif/svg/gif/drawio 原样复制)
const CONVERTIBLE_EXTS = new Set([".png", ".jpg", ".jpeg"]);

/**
 * 构建期图片处理:hash 命名 + PNG/JPEG→webp 转换 + 复制到 public/pics。
 *
 * 关键:转换与 imageMap 写入是原子的——输出扩展名直接写进 imageMap value,
 * rehypeReplaceImages 改写后的 src 永远指向磁盘上真实存在的文件。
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
          // 转码失败(如损坏图)退回原样复制,不阻断构建
          outBuf = buf;
          outExt = ext;
        }
      }
      const newName = `${hash}${outExt}`;
      await fs.writeFile(path.join(PUBLIC_PICS_DIR, newName), outBuf);

      const relPath = path.relative(CONTENT_PICS_DIR, fullPath);
      // Windows 路径分隔符替换为正斜杠，以匹配 markdown 中的 URL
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
        // 构建期明确指出哪篇文章的 frontmatter 坏
        // 注意:不要在模板 ${} 内写 as 类型断言,esbuild 会误判替换块边界
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`frontmatter 校验失败 [${rel}]: ${msg}`);
      }
      const slug = fileToSlug(rel);
      const toc = await extractToc(content);
      // 构建期预渲染:Node 环境下 shiki(Wasm)/rehype-raw/katex 全部可用
      const html = await renderMarkdown(content, imageMap);
      // 兜底:![[ 未展开(文件名含 ] 或语法错误)会漏进正文,这里 warn 提醒
      if (html.includes("![" + "[")) {
        console.warn(
          `[build-content] ⚠ ${rel}: 渲染产物残留未展开的 ![[ (文件名含 ] 或语法有误)`,
        );
      }
      return {
        slug,
        slugSegments: slug.split("/"),
        frontmatter,
        // 构建期算好字数,运行期不再需要 raw markdown(否则每篇全文进 worker bundle)
        words: countWords(content),
        hasMath: content.includes("$") || content.includes("\\begin{"),
        toc,
        html,
      };
    }),
  );

  // 按日期 desc 排序(与运行期 getAllPosts 一致),供 recent-posts 取 top5
  const byDateDesc = [...posts].sort(
    (a, b) =>
      new Date(b.frontmatter.date).getTime() -
      new Date(a.frontmatter.date).getTime(),
  );

  const indexMd = await fs.readFile(INDEX_MD_PATH, "utf8");
  const parsedIndex = matter(indexMd);
  // 首页 _index.md 也构建期渲染(含 recent-posts 短代码替换占位符)
  const indexHtml = await renderMarkdown(parsedIndex.content, imageMap);

  await fs.mkdir(OUT_DIR, { recursive: true });

  // JSON 是 JS 严格子集,JSON.stringify 已转义换行/引号/反引号等,合法且安全
  const output = `// AUTO-GENERATED by scripts/build-content.ts — 请勿手改。
// 构建期预解析 + 预渲染(content/posts/*.md + content/_index.md)。
// HTML 在构建期由 shiki/rehype 管线(Node 环境)生成,运行期无 fs/Wasm/DOM 依赖。
import type { Frontmatter } from "../lib/frontmatter";
import type { TocItem } from "../lib/toc";

export interface RawPost {
  slug: string;
  slugSegments: string[];
  frontmatter: Frontmatter;
  words: number;
  hasMath: boolean;
  toc: TocItem[];
  html: string;
}

export const POSTS: RawPost[] = ${JSON.stringify(posts)};

export const INDEX_HTML: string = ${JSON.stringify(indexHtml)};

export const INDEX_FRONTMATTER = ${JSON.stringify(parsedIndex.data)};
`;

  await fs.writeFile(OUT_FILE, output, "utf8");
  console.log(
    `[build-content] wrote ${posts.length} posts (pre-rendered) + index → ${path.relative(
      process.cwd(),
      OUT_FILE,
    )}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
