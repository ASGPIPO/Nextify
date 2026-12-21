import { getLatestDeployRun, GithubError } from "@/lib/server/github";
import { guardAdminRequest, jsonError, jsonResponse } from "@/lib/server/admin-guard";

export const dynamic = "force-dynamic";

/** GET /api/admin/deploy?sha=<commit sha> → 最近一次 Deploy workflow 运行状态 */
export async function GET(request: Request) {
  const denied = await guardAdminRequest(request);
  if (denied) return denied;

  const sha = new URL(request.url).searchParams.get("sha") ?? undefined;
  if (sha && !/^[0-9a-f]{40}$/.test(sha)) return jsonError(400, "sha 参数不合法");

  try {
    const run = await getLatestDeployRun(sha);
    return jsonResponse({ run });
  } catch (error) {
    if (error instanceof GithubError) return jsonError(error.status, error.message);
    console.error("admin deploy api failed:", error);
    return jsonError(500, "服务器内部错误");
  }
}
