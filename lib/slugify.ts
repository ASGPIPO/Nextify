import { slugify as trSlugify } from "transliteration";

/**
 * Relative path -> URL slug, preserving hierarchy, converting CJK to pinyin for ASCII safety.
 *
 * ASCII URLs are safer for Next.js catch-all routes during static export and better for SEO.
 * Example: 'JAVA/Concurrency/volatile & synchronized.md'
 *          -> 'java/concurrency/volatile-synchronized'
 *          '列表.md' -> 'lie-biao'
 */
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
