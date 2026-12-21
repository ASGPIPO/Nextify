import "server-only";

/**
 * GitHub Contents / Actions API 的最小客户端（服务端专用）。
 * 凭据只从 Worker secret 注入的 process.env 读取，任何错误信息都不回显 PAT。
 */
const API = "https://api.github.com";
const BRANCH = "main";

export class GithubError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function repo(): string {
  const value = process.env.GITHUB_REPO;
  if (!value) {
    throw new GithubError(500, "服务端未配置 GITHUB_REPO（owner/name），请用 wrangler secret put GITHUB_REPO 设置");
  }
  const match = /^[\w.-]+\/[\w.-]+$/.exec(value.trim());
  if (!match) {
    throw new GithubError(500, "GITHUB_REPO 格式应为 owner/name");
  }
  return value.trim();
}

function token(): string {
  const value = process.env.GITHUB_PAT;
  if (!value) {
    throw new GithubError(500, "服务端未配置 GITHUB_PAT，请用 wrangler secret put GITHUB_PAT 设置");
  }
  return value;
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "blog-admin",
      ...(init.headers ?? {}),
    },
  });
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

/**
 * 401/403 的统一文案：getFile 与 commitFile 共用，避免同一解释写多份。
 * 403 给出权限范围提示，而不是笼统的"读取失败"。
 */
function authError(status: 401 | 403, action: "读取" | "写入"): GithubError {
  if (status === 401) {
    return new GithubError(502, "GitHub 拒绝了凭据（HTTP 401），请检查 GITHUB_PAT 是否有效");
  }
  return new GithubError(
    502,
    `GitHub 拒绝${action}（HTTP 403）：GITHUB_PAT 可能缺少本仓库 Contents 读写权限，或已过期`,
  );
}

/** 字符串 → 标准 base64（Workers 的 btoa 不处理非 latin1，先走 UTF-8 字节）。 */
function base64Encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export interface GithubFile {
  path: string;
  sha: string;
  content: string;
}

/**
 * 读取文件原文。GitHub Contents API 对"路径不存在"和"仓库不存在/无权访问"
 * 都返回 404，这里无法区分，统一返回 null 交调用方处理。
 */
export async function getFile(path: string): Promise<GithubFile | null> {
  const res = await request(`/repos/${repo()}/contents/${encodePath(path)}?ref=${BRANCH}`);
  if (res.status === 404) return null;
  if (res.status === 401) throw authError(401, "读取");
  if (res.status === 403) throw authError(403, "读取");
  if (!res.ok) throw new GithubError(res.status, `GitHub 读取失败（HTTP ${res.status}）`);
  const json = (await res.json()) as { path: string; sha: string; content?: string; encoding?: string };
  if (typeof json.content !== "string" || json.encoding !== "base64") {
    throw new GithubError(502, "GitHub 返回了无法解析的文件内容");
  }
  // Workers 的 atob 不处理 unicode，走标准 base64 → 字节的解码
  const binary = atob(json.content.replace(/\n/g, ""));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const content = new TextDecoder().decode(bytes);
  return { path: json.path, sha: json.sha, content };
}

export interface CommitInput {
  path: string;
  content: string;
  message: string;
  /** 覆盖已有文件时必填：Contents API 用它做乐观锁，sha 不一致返回 409。 */
  sha?: string;
}

export interface CommitResult {
  /** 写入后文件的新 blob sha（GitHub Contents API 的 content.sha），供客户端下次乐观锁 */
  sha: string | null;
  commitSha: string;
  url: string;
}

export async function commitFile(input: CommitInput): Promise<CommitResult> {
  const res = await request(`/repos/${repo()}/contents/${encodePath(input.path)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: input.message,
      content: base64Encode(input.content),
      branch: BRANCH,
      ...(input.sha ? { sha: input.sha } : {}),
    }),
  });
  if (res.status === 409) {
    throw new GithubError(409, "文件已被其他提交修改，请重新加载后再保存");
  }
  if (res.status === 401) throw authError(401, "写入");
  if (res.status === 403) throw authError(403, "写入");
  if (res.status === 422) {
    // Contents API 单文件上限 1 MB，超出会 422；文件已存在却没带 sha 也是 422（sha 不匹配是 409，已由上面分支覆盖）
    throw new GithubError(422, "GitHub 拒绝写入（HTTP 422）：文件可能超过 1 MB 上限，或该路径刚被别人创建；请重新加载后再试");
  }
  if (!res.ok) {
    // GitHub 的 message 字段不含凭据，但为了保险只透出 HTTP 状态码
    throw new GithubError(res.status, `GitHub 写入失败（HTTP ${res.status}）`);
  }
  const json = (await res.json()) as {
    content?: { sha?: string } | null;
    commit: { sha: string; html_url: string };
  };
  const blobSha = json.content?.sha;
  return {
    sha: blobSha && /^[0-9a-f]{40}$/.test(blobSha) ? blobSha : null,
    commitSha: json.commit.sha,
    url: json.commit.html_url,
  };
}

export interface DeployRun {
  id: number;
  status: "queued" | "in_progress" | "completed" | "waiting" | "requested" | "pending";
  conclusion: "success" | "failure" | "cancelled" | "timed_out" | "action_required" | "neutral" | "skipped" | null;
  htmlUrl: string;
  headSha: string;
  /** 失败或取消时给出出错步骤名，便于前端直接展示原因。 */
  failedStep: string | null;
}

/**
 * 取 deploy workflow 最近一次运行。可选按 head_sha 过滤，这样编辑器能锁定
 * "这次保存触发的部署"，而不会被后续提交的运行覆盖。
 */
export async function getLatestDeployRun(headSha?: string): Promise<DeployRun | null> {
  const query = new URLSearchParams({ per_page: headSha ? "20" : "1", event: "push" });
  if (headSha) query.set("head_sha", headSha);
  const res = await request(`/repos/${repo()}/actions/workflows/deploy.yml/runs?${query}`);
  if (!res.ok) {
    // 细粒度 PAT 缺 actions:read 时返回 403/404：直接报错让前端停止轮询，
    // 而不是让作者对着"部署中"白等 12 分钟
    if (res.status === 403 || res.status === 404) {
      throw new GithubError(res.status, "无法查询部署状态：PAT 缺少 Actions 读取权限，或找不到 deploy workflow。请到 GitHub Actions 查看。");
    }
    throw new GithubError(res.status, `GitHub Actions 查询失败（HTTP ${res.status}）`);
  }
  const json = (await res.json()) as {
    workflow_runs: Array<{
      id: number;
      status: string;
      conclusion: string | null;
      html_url: string;
      head_sha: string;
    }>;
  };
  const run = json.workflow_runs?.[0];
  if (!run) return null;
  let failedStep: string | null = null;
  if (run.status === "completed" && run.conclusion !== "success") {
    failedStep = (await getFailedStep(run.id)) ?? "未知步骤";
  }
  return {
    id: run.id,
    status: run.status as DeployRun["status"],
    conclusion: run.conclusion as DeployRun["conclusion"],
    htmlUrl: run.html_url,
    headSha: run.head_sha,
    failedStep,
  };
};

async function getFailedStep(runId: number): Promise<string | null> {
  const res = await request(`/repos/${repo()}/actions/runs/${runId}/jobs?per_page=100`);
  if (!res.ok) return null;
  const json = (await res.json()) as {
    jobs: Array<{ name: string; steps: Array<{ name: string; conclusion: string | null }> }>;
  };
  for (const job of json.jobs ?? []) {
    const step = (job.steps ?? []).find((s) => s.conclusion === "failure");
    if (step) return `${job.name} › ${step.name}`;
  }
  return null;
}

/** 把 commit message 归一成 conventional 风格的一行。 */
export function buildCommitMessage(
  action: "create" | "update",
  title: string,
  isDraft: boolean,
): string {
  const scope = isDraft ? "draft" : "post";
  // 去掉换行，避免 title 里的换行破坏 commit message 格式
  const subject = title.replace(/\s+/g, " ").trim().slice(0, 72);
  return `${action === "create" ? "feat" : "fix"}(${scope}): ${action === "create" ? "新增" : "更新"}「${subject}」`;
}
