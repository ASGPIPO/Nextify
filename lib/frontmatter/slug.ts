import { slugify as trSlugify } from "transliteration";

export function fileToSlug(relPath: string): string {
  return relPath
    .replace(/\.md$/, "")
    .replace(/^\.\//, "")
    .split("/")
    .map((s) => trSlugify(s, { lowercase: true, separator: "-" }))
    .filter(Boolean)
    .join("/")
    .toLowerCase();
}

export function isReservedPostSlug(slug: string): boolean {
  return /^page\/[^/]+$/.test(slug);
}

/**
 * 文章标题 → content/posts 下的默认文件路径（不含目录与扩展名）。
 * 与构建期 fileToSlug 的规则一致（CJK 转拼音、小写、`-` 分隔），保证
 * 文件路径和最终 URL slug 一一对应；作者仍可在表单里改成任意子目录路径。
 */
export function defaultSlugFromTitle(title: string): string {
  return trSlugify(title, { lowercase: true, separator: "-" }).replace(/^-+|-+$/g, "");
}

/**
 * 校验作者填写的文章路径（相对 content/posts，不含扩展名）。
 * 只允许目录段 + `.md` 文件名，禁止 `..`、绝对路径、反斜杠、控制字符与
 * GitHub 保留名，避免把文件写到仓库其它位置。
 */
const SEGMENT = /^[^/\\\u0000-\u001f%?*:|"<>]+$/;

export function normalizePostPath(input: string): string | null {
  // 绝对路径直接拒绝（不"好心"去掉前导斜杠），作者填的就是相对 content/posts 的路径
  let value = input.trim().replace(/\\/g, "/").replace(/\.md$/i, "");
  if (!value || value.startsWith("/")) return null;
  const segments: string[] = [];
  for (const raw of value.split("/")) {
    const segment = raw.trim();
    if (!segment || segment === "." || segment === ".." || !SEGMENT.test(segment)) return null;
    segments.push(segment);
  }
  value = segments.join("/");
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(segments[segments.length - 1])) return null;
  const slug = fileToSlug(`${value}.md`);
  if (!slug || isReservedPostSlug(slug)) return null;
  return `${value}.md`;
}

const POSTS_PREFIX = "content/posts/";

/**
 * 管理端 API 的 path 参数（content/posts 下的完整路径，含 .md）→ 规范化路径。
 * 必须先去前缀再走 normalizePostPath，这样 `content/posts/../../x.md` 这类
 * 会被逐段拒绝，而不是被一个宽松的正则放过去。
 */
export function normalizeContentPostPath(input: string | null | undefined): string | null {
  if (!input || !input.startsWith(POSTS_PREFIX)) return null;
  const normalized = normalizePostPath(input.slice(POSTS_PREFIX.length));
  return normalized ? `${POSTS_PREFIX}${normalized}` : null;
}
