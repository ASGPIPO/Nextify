import { isReservedPostSlug } from "../frontmatter/slug.ts";

interface PostSlugSource {
  file: string;
  slug: string;
}

export function validatePostSlugs(entries: readonly PostSlugSource[]): void {
  const issues: string[] = [];
  const bySlug = new Map<string, string[]>();
  for (const { file, slug } of entries) {
    if (!slug) {
      issues.push(`Empty slug from ${file}`);
      continue;
    }
    if (isReservedPostSlug(slug)) {
      issues.push(
        `Reserved slug "${slug}" (/posts/${slug}/) from ${file} conflicts with /posts/page/[pageNumber]`,
      );
    }
    const files = bySlug.get(slug);
    if (files) files.push(file);
    else bySlug.set(slug, [file]);
  }
  for (const [slug, files] of bySlug) {
    if (files.length > 1) {
      issues.push(`Duplicate slug "${slug}" (/posts/${slug}/) from ${files.join(", ")}`);
    }
  }
  if (issues.length) {
    throw new Error(`Invalid post slugs:\n${issues.map((issue) => `  ${issue}`).join("\n")}`);
  }
}
