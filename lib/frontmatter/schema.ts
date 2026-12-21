import { z } from "zod";
import type { Frontmatter } from "../content-types.ts";

/**
 * tag / category 输入：数组、单个字符串或逗号分隔字符串都接受。
 * 构建期解析与 /admin 表单提交共用这一份归一化规则。
 */
export const TaxonomyInputSchema = z
  .union([z.array(z.string()), z.string()])
  .transform((value) => {
    const items = typeof value === "string" ? value.split(",") : value;
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of items) {
      const term = raw.trim();
      if (!term) continue;
      const key = term.normalize("NFC").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(term);
    }
    return out;
  });

const DATE_PREFIX_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDay = month === 2 && leap ? 29 : MONTH_DAYS[month - 1];
  return day <= maxDay;
}

function hasValidCalendarDate(value: string): boolean {
  const match = DATE_PREFIX_PATTERN.exec(value);
  return match !== null && isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}/, "date 必须以 YYYY-MM-DD 开头")
  .refine(
    (value) => hasValidCalendarDate(value) && !Number.isNaN(Date.parse(value)),
    "date 不是有效日期",
  );

/**
 * Post frontmatter schema, shared by the build pipeline and /admin.
 * Validates the normalized shape only: Obsidian-style input ("Creation date",
 * single / comma-separated tags, missing title) is normalized by
 * normalizeFrontmatter in ./parse.ts first. Do not parse raw YAML data with it.
 */
const frontmatterSchema = z.object({
  title: z.string(),
  // Keep raw string, display first 10 chars to avoid timezone shift
  // Validate date prefix to support both YYYY-MM-DD and full ISO formats, preventing silent NaN sorting bugs.
  date: dateSchema,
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
