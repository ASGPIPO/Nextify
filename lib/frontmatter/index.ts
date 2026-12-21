import { z } from "zod";
import type { Frontmatter } from "../content-types.ts";
import { TaxonomyInputSchema, dateSchema } from "./schema.ts";

/**
 * frontmatter 的 schema、归一化与解析都在 ./schema.ts / ./parse.ts，
 * 构建期（scripts/build-content.ts）与 /admin API 共用同一份实现。
 * 这里只保留管理端专属的写入校验与 YAML 序列化。
 */
export { FrontmatterSchema, TaxonomyInputSchema } from "./schema.ts";
export { normalizeFrontmatter, parseFrontmatter, splitFrontmatter } from "./parse.ts";

/**
 * 严格版（供 API 路由校验客户端提交）：布尔字段只接受布尔，title/date 必须是字符串。
 * 各字段带上限，防止恶意/误操作把超大 payload 写进仓库。
 */
export const PostInputSchema = z.object({
  title: z.string().trim().min(1, "title 不能为空").max(300, "title 过长（最多 300 字）"),
  date: dateSchema.max(64, "date 过长"),
  description: z.string().max(2000, "description 过长（最多 2000 字）").optional(),
  tags: TaxonomyInputSchema.pipe(z.array(z.string().max(100, "单个 tag 过长")).max(50, "tag 最多 50 个")).default([]),
  categories: TaxonomyInputSchema.pipe(
    z.array(z.string().max(100, "单个 category 过长")).max(50, "category 最多 50 个"),
  ).default([]),
  isPrivate: z.boolean().default(false),
  isDraft: z.boolean().default(false),
  numbered: z.boolean().default(false),
});

export type PostInput = z.output<typeof PostInputSchema>;

/**
 * frontmatter 对象 → YAML 文本块。格式与 content/posts 现有文章保持一致：
 * 字符串带双引号、数组用多行列表、空数组写 `[]`。
 *
 * 安全性：所有字符串都经 JSON.stringify，而 YAML 是 JSON 的超集，所以
 * title 里含 `---`、`:`、`#`、换行、或 "true"/"null" 这类会被 YAML 特殊解释的值
 * 都不可能逃逸出 frontmatter 块；解析回来一定得到原字符串。
 */
export function serializePostFrontmatter(frontmatter: Frontmatter): string {
  const lines: string[] = [];
  const push = (key: string, value: string | boolean | string[]) => {
    if (typeof value === "string") {
      lines.push(`${key}: ${JSON.stringify(value)}`);
    } else if (typeof value === "boolean") {
      lines.push(`${key}: ${value}`);
    } else if (value.length === 0) {
      lines.push(`${key}: []`);
    } else {
      lines.push(`${key}: [`);
      for (const item of value) {
        lines.push(`    ${JSON.stringify(item)},`);
      }
      lines.push("]");
    }
  };
  push("title", frontmatter.title);
  push("date", frontmatter.date);
  if (frontmatter.description !== undefined) push("description", frontmatter.description);
  push("tags", frontmatter.tags);
  push("categories", frontmatter.categories);
  if (frontmatter.isPrivate) lines.push("isPrivate: true");
  if (frontmatter.isDraft) lines.push("isDraft: true");
  if (frontmatter.numbered) lines.push("numbered: true");
  return `---\n${lines.join("\n")}\n---\n`;
}
