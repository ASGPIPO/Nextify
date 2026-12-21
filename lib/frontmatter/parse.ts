import matter from "gray-matter";
import type { Frontmatter } from "../content-types.ts";
import { FrontmatterSchema, TaxonomyInputSchema, isValidCalendarDate } from "./schema.ts";

function fail(field: string | undefined, message: string): never {
  throw new Error(`frontmatter 校验失败：${field ? `${field}：` : ""}${message}`);
}

/**
 * Normalizes Obsidian-style frontmatter into the shared schema:
 * - missing / empty title falls back to the filename
 * - "Creation date" maps to date
 * - YAML Date objects become YYYY-MM-DD
 * - tags/categories accept arrays, a single string, or comma-separated strings
 *   (trimmed, de-duplicated case-insensitively)
 */
export function normalizeFrontmatter(
  data: Record<string, unknown>,
  filename: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data };
  if (out.title == null || out.title === "") {
    out.title = filename;
  }
  if (out.date == null && out["Creation date"] != null) {
    const v = out["Creation date"];
    out.date = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();
  }
  if (out.date instanceof Date) {
    out.date = out.date.toISOString().slice(0, 10);
  }
  for (const k of ["tags", "categories"]) {
    if (out[k] == null) {
      delete out[k];
    } else {
      const parsed = TaxonomyInputSchema.safeParse(out[k]);
      if (!parsed.success) {
        fail(k, parsed.error.issues[0]?.message ?? "必须是字符串或字符串数组");
      }
      out[k] = parsed.data;
    }
  }
  return out;
}

interface YamlNode {
  input: string;
  position: number;
  kind: string | null;
  result: unknown;
}

export function splitFrontmatter(raw: string): { data: Record<string, unknown>; content: string } {
  const invalidDates = new Set<Date>();
  let scalarStart = 0;
  const { data, content } = matter(raw, {
    listener(event: string, node: YamlNode) {
      if (event === "open") {
        scalarStart = node.position;
        return;
      }
      if (node.kind !== "scalar" || !(node.result instanceof Date)) return;
      const source = node.input.slice(scalarStart, node.position);
      const date = [...source.matchAll(/(\d{4})-(\d{1,2})-(\d{1,2})/g)].at(-1);
      if (date && !isValidCalendarDate(Number(date[1]), Number(date[2]), Number(date[3]))) {
        invalidDates.add(node.result);
      }
    },
    engines: {
      javascript: {
        parse(): never {
          fail(undefined, "frontmatter 语言标记不受支持，只支持 YAML");
        },
      },
    },
  });
  if (invalidDates.has(data?.date ?? data?.["Creation date"])) fail("date", "date 不是有效日期");
  return { data: data as Record<string, unknown>, content };
}

export function parseFrontmatter(
  raw: string,
  filename: string,
): {
  frontmatter: Frontmatter;
  content: string;
} {
  const { data, content } = splitFrontmatter(raw);
  const parsed = FrontmatterSchema.safeParse(
    normalizeFrontmatter(data, filename),
  );
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.length ? issue.path.join(".") : undefined;
    fail(field, issue?.message ?? "未知错误");
  }
  return { frontmatter: parsed.data, content };
}
