import "server-only";
import { isAdmin } from "./auth.ts";

// 管理端响应含私有/草稿正文，任何一层缓存都不许存
const ADMIN_HEADERS = { "Cache-Control": "no-store" };

export const jsonResponse = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: ADMIN_HEADERS });

export const jsonError = (status: number, message: string) =>
  jsonResponse({ error: message }, status);

/**
 * 管理端 API 的统一门：
 * 1. isAdmin()（CF Access JWT + ADMIN_EMAILS，dev 下 LOCAL_ADMIN=1 直通）；
 * 2. 写操作要求 Origin / Sec-Fetch-Site 同源，阻挡跨站表单 / fetch 触发的 CSRF。
 *    浏览器对跨域 PUT 会先发 CORS preflight，而本路由不返回任何 CORS 头，
 *    所以实际请求永远到不了这里；这里再做一次是为了不依赖浏览器行为。
 */
export async function guardAdminRequest(request: Request, mutation = false): Promise<Response | null> {
  if (!(await isAdmin())) {
    return jsonError(401, "未登录或无管理员权限");
  }
  if (mutation && !isSameOrigin(request)) {
    return jsonError(403, "跨站请求被拒绝");
  }
  return null;
}

export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  // 现代浏览器都会带 Sec-Fetch-Site；same-origin / none（地址栏直开）放行
  if (site !== null) return site === "same-origin" || site === "none";
  // 没带 Sec-Fetch-Site 时退回 Origin 头比对（Origin 缺失视为跨站）
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}
