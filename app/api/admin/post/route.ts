import { z } from "zod";
import {
  PostInputSchema,
  parseFrontmatter,
  serializePostFrontmatter,
} from "@/lib/frontmatter";
import { resolveShaConflict } from "@/lib/frontmatter/conflict";
import { normalizeContentPostPath } from "@/lib/frontmatter/slug";
import { buildCommitMessage, commitFile, GithubError, getFile } from "@/lib/server/github";
import { guardAdminRequest, jsonError, jsonResponse } from "@/lib/server/admin-guard";

export const dynamic = "force-dynamic";

/** 正文上限（字符数）；JSON 里中文占 3 字节，所以请求体字节上限放宽到 2 MiB */
const MAX_CONTENT_CHARS = 1024 * 1024;
const MAX_BODY_BYTES = 2 * MAX_CONTENT_CHARS;

function handleError(error: unknown): Response {
  if (error instanceof GithubError) return jsonError(error.status, error.message);
  // 未预期错误：只记录类型，不把 error.message（可能含 fetch 细节）回给客户端
  console.error("admin post api failed:", error);
  return jsonError(500, "服务器内部错误");
}

/** GET /api/admin/post?path=content/posts/X.md → 原文 + sha */
export async function GET(request: Request) {
  const denied = await guardAdminRequest(request);
  if (denied) return denied;

  const path = normalizeContentPostPath(new URL(request.url).searchParams.get("path"));
  if (!path) {
    return jsonError(400, "path 参数不合法");
  }

  try {
    const file = await getFile(path);
    if (!file) return jsonError(404, "文件不存在");
    let split: ReturnType<typeof parseFrontmatter>;
    try {
      split = parseFrontmatter(file.content, filenameOf(file.path));
    } catch (error) {
      // 文章自身 frontmatter 不合法：告诉作者哪里不合法，而不是报一个不透明的 500
      const detail =
        error instanceof Error && error.message.startsWith("frontmatter 校验失败")
          ? error.message
          : "文章 YAML frontmatter 无法解析，请到 GitHub 检查文件头部";
      return jsonError(422, detail);
    }
    const { frontmatter, content } = split;
    return jsonResponse({
      path: file.path,
      sha: file.sha,
      frontmatter,
      content,
    });
  } catch (error) {
    return handleError(error);
  }
}

function filenameOf(path: string): string {
  const base = path.split("/").pop() ?? "post";
  return base.replace(/\.md$/i, "");
}

/** PUT /api/admin/post — 新建或更新文章，commit 到 main */
export async function PUT(request: Request) {
  const denied = await guardAdminRequest(request, /* mutation */ true);
  if (denied) return denied;

  // 先看 Content-Length 再解析，避免把超大 body 整个读进内存
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) return jsonError(413, "请求体过大");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "请求体不是合法 JSON");
  }

  const parsed = PostInputSchema.merge(
    // path 与正文独立校验：path 不进 frontmatter，正文只要求是字符串
    z.object({
      path: z.string().min(1).max(500, "path 过长"),
      content: z.string().max(MAX_CONTENT_CHARS, "正文过大（上限 1 MiB）"),
      sha: z
        .string()
        .regex(/^[0-9a-f]{40}$/, "sha 格式不合法")
        .optional(),
    }),
  ).safeParse(body);
  if (!parsed.success) {
    return jsonError(400, parsed.error.issues.map((i) => i.message).join("；") || "参数不合法");
  }
  const { path: rawPath, content, sha, ...frontmatter } = parsed.data;

  // 客户端发的是 content/posts 下的完整路径（与 GET 一致），逐段校验，不能再拼前缀
  const fullPath = normalizeContentPostPath(rawPath);
  if (!fullPath) return jsonError(400, "文章路径不合法（须在 content/posts 下，不能包含 ..、绝对路径或特殊字符）");
  const title = frontmatter.title.trim();

  try {
    const existing = await getFile(fullPath);
    // 乐观锁：已有文件必须带一致的 sha；新文件不该带 sha。详见 resolveShaConflict。
    const conflict = resolveShaConflict(existing?.sha, sha);
    if (conflict) return jsonError(409, conflict);

    const result = await commitFile({
      path: fullPath,
      // 正文补一个结尾换行，与仓库里其它 markdown 文件一致
      content: serializePostFrontmatter(frontmatter) + content.replace(/\n*$/, "\n"),
      message: buildCommitMessage(existing ? "update" : "create", title, frontmatter.isDraft),
      ...(existing ? { sha: existing.sha } : {}),
    });
    // sha 是写入后的新 blob sha，客户端拿它作为下一次保存的乐观锁依据
    return jsonResponse({ path: fullPath, sha: result.sha, commitSha: result.commitSha, url: result.url });
  } catch (error) {
    return handleError(error);
  }
}
