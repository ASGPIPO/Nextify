import matter from "gray-matter";
import { z } from "zod";
import type { Frontmatter } from "../content-types.ts";

/**
 * Post frontmatter schema.
 * Supports standard Obsidian-style fields, mapping "Creation date" to date,
 * and arrays or comma-separated strings for tags/categories.
 * title required: fallback to filename in normalizeFrontmatter if missing.
 */
const frontmatterSchema = z.object({
  title: z.string(),
  // Keep raw string, display first 10 chars to avoid timezone shift
  // Validate date prefix to support both YYYY-MM-DD and full ISO formats, preventing silent NaN sorting bugs.
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}/, "date must start with YYYY-MM-DD"),
  description: z.string().optional(),
  tags: z.array(z.string()).default([]),
  categories: z.array(z.string()).default([]),
  isPrivate: z.boolean().default(false),
  isDraft: z.boolean().default(false),
  numbered: z.boolean().default(false),
} satisfies { [Key in keyof Frontmatter]-?: z.ZodType<Frontmatter[Key]> });

// The domain type must also fit the schema output, including optional fields.
export const FrontmatterSchema = frontmatterSchema satisfies (
  Frontmatter extends z.output<typeof frontmatterSchema> ? typeof frontmatterSchema : never
);

/**
 * Normalizes frontmatter fields into the standard schema.
 */
function normalizeFrontmatter(
  data: Record<string, unknown>,
  filename: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data };
  if (out.title == null || out.title === "") {
    out.title = filename;
  }
  if (out.date == null && out["Creation date"] != null) {
    const v = out["Creation date"];
    out.date = typeof v === "string" ? v.trim() : v;
  }
  for (const k of ["tags", "categories"]) {
    if (out[k] == null) {
      delete out[k];
    } else if (typeof out[k] === "string") {
      // Wrap single string tag from Obsidian into an array; use YAML list for multiple tags
      out[k] = [out[k]];
    }
  }
  return out;
}

export function parseFrontmatter(
  raw: string,
  filename: string,
): {
  frontmatter: Frontmatter;
  content: string;
} {
  const { data, content } = matter(raw);
  const parsed = FrontmatterSchema.safeParse(
    normalizeFrontmatter(data, filename),
  );
  if (!parsed.success) {
    throw new Error(
      `frontmatter validation failed:\n${parsed.error.message}`,
    );
  }
  return { frontmatter: parsed.data, content };
}
