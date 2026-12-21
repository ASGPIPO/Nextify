"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { TagInput } from "./TagInput";
import type { Frontmatter } from "@/lib/content-types";
import { defaultSlugFromTitle } from "@/lib/frontmatter/slug";
import { sortTaxonomyByCount } from "@/lib/taxonomy";
import type { TaxonomyTerm } from "@/lib/taxonomy";

// CodeMirror 只随 /admin chunk 按需加载
const MarkdownEditor = dynamic(() => import("./MarkdownEditor"), {
  ssr: false,
  loading: () => <div className="admin-editor-loading">加载中</div>,
});

export interface AdminPostSummary {
  /** content/posts 下的相对路径（含 .md），用于 GET 原文 */
  path: string;
  title: string;
  date: string;
  isDraft: boolean;
  isPrivate: boolean;
}

interface AdminEditorProps {
  posts: AdminPostSummary[];
  tags: TaxonomyTerm[];
  categories: TaxonomyTerm[];
  /** 服务端算好的 YYYY-MM-DD，作为新文章默认日期的 SSR 初值（挂载后会按本地时区修正） */
  today: string;
}

interface LoadedPost {
  path: string;
  sha: string | null;
  frontmatter: Frontmatter;
  content: string;
}

type SaveMode = "draft" | "publish";

const UNSAVED_MESSAGE = "有未保存的修改，切换会丢失。继续？";
const UNPUBLISH_MESSAGE = "该文章已发布，保存为草稿会将它下线。继续？";
const DEPLOYING = "部署进行中";

/** GitHub Actions conclusion → 短标签；未知值原样显示，避免吞掉新枚举 */
const DEPLOY_FAILURE_LABEL: Record<string, string> = {
  failure: "失败",
  timed_out: "超时",
  action_required: "需处理",
  startup_failure: "启动失败",
};

// next.config 开了 trailingSlash，不带斜杠的 API 路径会被 308 一次；直接请求带斜杠版本
const POST_API = "/api/admin/post/";
const DEPLOY_API = "/api/admin/deploy/";

interface DeployState {
  /** unknown：查不到部署状态（登录过期 / PAT 缺 actions:read），已停止轮询 */
  status: "idle" | "pending" | "success" | "failed" | "unknown";
  detail: string;
  url?: string;
}

/** 409 时拉到的远端版本，供作者决定覆盖还是加载 */
interface RemoteVersion {
  sha: string;
  frontmatter: Frontmatter;
  content: string;
}

interface ConflictState {
  message: string;
  mode: SaveMode;
  /** null 表示远端已不存在（GET 404），只能选择重新创建 */
  remote: RemoteVersion | null;
  unpublishConfirmed: boolean;
}

/** 新文章的 date 留空：渲染时取本地日期，保存时才写死成具体值 */
function emptyPost(path: string): LoadedPost {
  return {
    path,
    sha: null,
    frontmatter: {
      title: "",
      date: "",
      description: "",
      tags: [],
      categories: [],
      isPrivate: false,
      // 新文章默认草稿
      isDraft: true,
      numbered: false,
    },
    content: "",
  };
}

/** 浏览器本地日期（Workers 上服务端算的是 UTC，东八区 0-8 点会差一天） */
function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const subscribeNothing = () => () => {};

async function readError(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { error?: string };
    return json.error ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

function sameMeta(a: LoadedPost, b: LoadedPost): boolean {
  const x = a.frontmatter;
  const y = b.frontmatter;
  return (
    a.path === b.path &&
    x.title === y.title &&
    x.date === y.date &&
    (x.description ?? "") === (y.description ?? "") &&
    x.isPrivate === y.isPrivate &&
    x.isDraft === y.isDraft &&
    x.numbered === y.numbered &&
    x.tags.length === y.tags.length &&
    x.tags.every((tag, i) => tag === y.tags[i]) &&
    x.categories.length === y.categories.length &&
    x.categories.every((category, i) => category === y.categories[i])
  );
}

function ConflictDialog({
  conflict,
  onOverwrite,
  onLoadRemote,
  onClose,
}: {
  conflict: ConflictState;
  onOverwrite: () => void;
  onLoadRemote: (remote: RemoteVersion) => void;
  onClose: () => void;
}) {
  const remote = conflict.remote;
  return (
    <div className="admin-alert error" role="alertdialog">
      <p style={{ whiteSpace: "pre-line", margin: 0 }}>{conflict.message}</p>
      {remote ? (
        <>
          <div className="admin-conflict-actions">
            <button
              type="button"
              className="admin-btn primary"
              onClick={onOverwrite}
              title="用编辑器内容覆盖远端版本"
            >
              覆盖远端
            </button>
            <button
              type="button"
              className="admin-btn"
              onClick={() => onLoadRemote(remote)}
              title="丢弃本地修改"
            >
              加载远端
            </button>
            <button type="button" className="admin-btn" onClick={onClose}>
              取消
            </button>
          </div>
        </>
      ) : (
        <div className="admin-conflict-actions">
          <button type="button" className="admin-btn primary" onClick={onOverwrite}>
            重新创建
          </button>
          <button type="button" className="admin-btn" onClick={onClose}>
            关闭
          </button>
        </div>
      )}
    </div>
  );
}

export default function AdminEditor({ posts, tags, categories, today }: AdminEditorProps) {
  // 新文章默认日期：SSR 与 hydration 用服务端给的 today（两边一致），挂载后切到浏览器本地日期
  const localDate = useSyncExternalStore(subscribeNothing, localToday, () => today);
  const [post, setPost] = useState<LoadedPost>(() => emptyPost(""));
  const [loadId, setLoadId] = useState(0);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [deploy, setDeploy] = useState<DeployState>({ status: "idle", detail: "" });
  const [search, setSearch] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 每次开始新的部署轮询 +1；旧一轮的回调发现自己过期就直接退出
  const pollGen = useRef(0);
  // 有未保存修改时，切换文章 / 关闭页面要先确认，避免误点丢稿
  const [saved, setSaved] = useState(() => ({ body: "", post: emptyPost("") }));
  const dirty = body !== saved.body || !sameMeta(post, saved.post);

  const fm = post.frontmatter;
  const slugPath = post.path.replace(/^content\/posts\//, "").replace(/\.md$/, "");
  const dateValue = fm.date || localDate;

  const setField = <K extends keyof Frontmatter>(key: K, value: Frontmatter[K]) => {
    setPost((p) => ({ ...p, frontmatter: { ...p.frontmatter, [key]: value } }));
  };

  const setPath = (value: string) => {
    setSlugEdited(value.trim() !== "");
    setPost((p) => ({ ...p, path: value ? `content/posts/${value.replace(/\.md$/i, "")}.md` : "" }));
  };

  const onBodyChange = (value: string) => {
    setBody(value);
  };

  const onTitleChange = (title: string) => {
    setField("title", title);
    // 新文章且作者没手动改过路径：跟随标题自动生成
    if (!post.sha && !slugEdited) {
      const slug = defaultSlugFromTitle(title);
      setPost((p) => ({ ...p, path: slug ? `content/posts/${slug}.md` : "" }));
    }
  };

  const stopPolling = useCallback(() => {
    pollGen.current += 1;
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
    setDeploy({ status: "idle", detail: "" });
  }, []);

  const resetPost = useCallback(
    (next: LoadedPost, content: string) => {
      setPost(next);
      setLoadId((id) => id + 1);
      setBody(content);
      setSaved({ body: content, post: next });
      setError(null);
      setNotice(null);
      setConflict(null);
      setSlugEdited(Boolean(next.sha));
      stopPolling();
    },
    [stopPolling],
  );

  async function openPost(path: string) {
    if (dirty && !window.confirm(UNSAVED_MESSAGE)) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    setLoading(true);
    try {
      const res = await fetch(`${POST_API}?path=${encodeURIComponent(path)}`);
      if (!res.ok) {
        setError(await readError(res));
        return;
      }
      const data = (await res.json()) as LoadedPost & { sha: string };
      resetPost({ ...data, sha: data.sha }, data.content);
    } catch {
      setError("加载失败");
    } finally {
      setBusy(false);
      setLoading(false);
    }
  }

  async function save(mode: SaveMode, overwrite?: ConflictState) {
    // 空摘要不写进 frontmatter，避免给没有 description 的旧文章凭空加一行空值
    const next: Frontmatter = {
      ...fm,
      description: fm.description || undefined,
      date: dateValue,
      isDraft: mode === "draft" ? true : false,
    };
    if (!post.path) {
      setError("缺少标题或路径");
      return;
    }
    const baseline = overwrite ? overwrite.remote : saved.post;
    const unpublishing = mode === "draft" && baseline?.frontmatter.isDraft === false;
    if (unpublishing && !overwrite?.unpublishConfirmed && !window.confirm(UNPUBLISH_MESSAGE)) return;
    const sha = overwrite ? overwrite.remote?.sha : post.sha;
    stopPolling();
    setBusy(true);
    setError(null);
    setNotice(null);
    setConflict(null);
    setDeploy({ status: "pending", detail: "正在提交…" });
    try {
      const res = await fetch(POST_API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...next, path: post.path, content: body, sha: sha ?? undefined }),
      });
      if (res.status === 409) {
        // 不静默覆盖，也不丢作者本地正文：只把远端版本拉下来供作者选择
        const message = await readError(res);
        const remote = await fetch(`${POST_API}?path=${encodeURIComponent(post.path)}`);
        if (!remote.ok && remote.status !== 404) {
          // 远端版本拉不到（登录过期 / GitHub 故障）时不能给"重新创建"这种可能丢内容的选项
          setError(`${message} · 远端版本加载失败：${await readError(remote)}`);
          setDeploy({ status: "idle", detail: "" });
          return;
        }
        const remoteData = remote.ok ? ((await remote.json()) as RemoteVersion) : null;
        setConflict({ message, mode, remote: remoteData, unpublishConfirmed: unpublishing || !!overwrite?.unpublishConfirmed });
        setDeploy({ status: "idle", detail: "" });
        return;
      }
      if (!res.ok) {
        const message = await readError(res);
        setError(message);
        setDeploy({ status: "idle", detail: "" });
        return;
      }
      const data = (await res.json()) as { path: string; sha: string | null; commitSha: string; url: string };
      setPost((p) => ({ ...p, path: data.path, sha: data.sha, frontmatter: next }));
      // GitHub 没回 content.sha 时 post.sha 仍是 null：锁住路径，免得改标题又重生成路径、下次保存变成新建副本
      setSlugEdited(true);
      // 保存期间若继续在编辑器里打字，那部分仍算未保存
      setSaved({ body, post: { path: data.path, sha: data.sha, frontmatter: next, content: body } });
      setNotice(
        `${mode === "draft" ? "草稿已提交" : "文章已提交"} · ${data.commitSha.slice(0, 7)}`,
      );
      setDeploy({ status: "pending", detail: DEPLOYING, url: data.url });
      pollGen.current += 1;
      pollDeploy(data.commitSha, 0, pollGen.current);
    } catch {
      setError("保存失败");
      setDeploy({ status: "idle", detail: "" });
    } finally {
      setBusy(false);
    }
  }

  function pollDeploy(commitSha: string, attempt: number, gen: number) {
    if (gen !== pollGen.current) return;
    if (pollTimer.current) clearTimeout(pollTimer.current);
    // 最多轮询 12 分钟；之后停在"部署中"，作者可手动刷新
    if (attempt > 48) {
      setDeploy((d) => ({ ...d, detail: DEPLOYING }));
      return;
    }
    pollTimer.current = setTimeout(async () => {
      if (gen !== pollGen.current) return;
      try {
        const res = await fetch(`${DEPLOY_API}?sha=${encodeURIComponent(commitSha)}`);
        if (gen !== pollGen.current) return;
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          // 登录过期 / PAT 缺 actions:read / 找不到 workflow：停止轮询，别让作者白等
          const message = await readError(res);
          if (gen !== pollGen.current) return;
          setDeploy({ status: "unknown", detail: message });
          return;
        }
        if (!res.ok) {
          // 5xx（GitHub 故障等）：边重试边告诉作者查不到状态，别让他们对着"部署进行中…"等到 12 分钟超时
          const message = await readError(res);
          if (gen !== pollGen.current) return;
          setDeploy((d) => ({ ...d, detail: `${message} · 正在重试` }));
          return pollDeploy(commitSha, attempt + 1, gen);
        }
        const { run } = (await res.json()) as {
          run: {
            status: string;
            conclusion: string | null;
            htmlUrl: string;
            failedStep: string | null;
          } | null;
        };
        if (gen !== pollGen.current) return;
        if (run?.status === "completed") {
          if (run.conclusion === "success") {
            setDeploy({ status: "success", detail: "已上线", url: run.htmlUrl });
          } else if (run.conclusion === "cancelled") {
            // deploy.yml 的 concurrency 是 cancel-in-progress：连续保存两次，前一次运行会被后一次取消，不是失败
            setDeploy({
              status: "unknown",
              detail: "已取消",
              url: run.htmlUrl,
            });
          } else {
            const label = (run.conclusion && DEPLOY_FAILURE_LABEL[run.conclusion]) ?? "失败";
            setDeploy({
              status: "failed",
              detail: `部署${label}${run.failedStep ? ` · ${run.failedStep}` : ""}`,
              url: run.htmlUrl,
            });
          }
          return;
        }
        setDeploy((d) => ({ ...d, status: "pending", detail: DEPLOYING, url: run?.htmlUrl ?? d.url }));
        pollDeploy(commitSha, attempt + 1, gen);
      } catch {
        if (gen === pollGen.current) pollDeploy(commitSha, attempt + 1, gen);
      }
    }, 15_000);
  }

  function loadRemote(remote: RemoteVersion) {
    const next = { ...post, sha: remote.sha, frontmatter: remote.frontmatter, content: remote.content };
    setPost(next);
    setLoadId((id) => id + 1);
    setBody(remote.content);
    setSaved({ body: remote.content, post: next });
    setConflict(null);
    setNotice("已加载远端");
  }

  useEffect(() => stopPolling, [stopPolling]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // 旧 Chromium / Safari 仍要求设置 returnValue 才会弹确认框
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? posts.filter((p) => p.title.toLowerCase().includes(q) || p.path.toLowerCase().includes(q))
      : posts;
    return [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [posts, search]);

  const tagNames = useMemo(() => sortTaxonomyByCount(tags).map((t) => t.name), [tags]);
  const categoryNames = useMemo(() => sortTaxonomyByCount(categories).map((t) => t.name), [categories]);

  function newPost() {
    if (dirty && !window.confirm(UNSAVED_MESSAGE)) return;
    resetPost(emptyPost(""), "");
  }

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <button type="button" className="admin-new" onClick={newPost} disabled={busy}>
          ＋ 新文章
        </button>
        <input
          className="admin-search"
          placeholder="搜索…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="搜索文章"
        />
        <ul className="admin-post-list">
          {filtered.map((p) => (
            <li key={p.path}>
              <button
                type="button"
                className={`admin-post-item${p.path === post.path ? " active" : ""}`}
                onClick={() => openPost(p.path)}
                disabled={busy}
                title={p.path}
              >
                <span className="admin-post-title">{p.title}</span>
                <span className="admin-post-meta">
                  {p.isDraft && <span className="admin-badge draft">草稿</span>}
                  {p.isPrivate && <span className="admin-badge private">私有</span>}
                  <span>{p.date.slice(0, 10)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main className="admin-main">
        {error && (
          <div className="admin-alert error" role="alert">
            {error}
          </div>
        )}
        {notice && <div className="admin-alert ok">{notice}</div>}
        {deploy.status !== "idle" && (
          <div
            className={`admin-alert deploy ${deploy.status}`}
            role="status"
            title={deploy.detail === "已取消" ? "已被更新的提交取消，以最新一次部署为准" : undefined}
          >
            {deploy.detail}
            {deploy.url && (
              <>
                {" "}
                <a href={deploy.url} target="_blank" rel="noreferrer">
                  Actions →
                </a>
              </>
            )}
          </div>
        )}
        {conflict && (
          <ConflictDialog
            conflict={conflict}
            onOverwrite={() => save(conflict.mode, conflict)}
            onLoadRemote={loadRemote}
            onClose={() => setConflict(null)}
          />
        )}

        <div className="admin-form-grid">
          <label className="admin-field">
            <span className="admin-label">标题 *</span>
            <input
              className="admin-input"
              value={fm.title}
              onChange={(e) => onTitleChange(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="admin-field">
            <span className="admin-label">日期</span>
            <input
              className="admin-input"
              value={dateValue}
              onChange={(e) => setField("date", e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="admin-field">
            <span className="admin-label">文件路径</span>
            <input
              className="admin-input"
              value={slugPath}
              onChange={(e) => setPath(e.target.value)}
              disabled={busy || Boolean(post.sha)}
              placeholder="java/concurrency/my-post"
              title={post.sha ? "路径已锁定" : "相对 content/posts，不含 .md"}
              spellCheck={false}
            />
          </label>
          <label className="admin-field">
            <span className="admin-label">摘要</span>
            <input
              className="admin-input"
              value={fm.description ?? ""}
              onChange={(e) => setField("description", e.target.value)}
              disabled={busy}
            />
          </label>
          <TagInput
            key={`tags:${loadId}`}
            label="标签"
            values={fm.tags}
            suggestions={tagNames}
            onChange={(tags) => setField("tags", tags)}
            placeholder="添加标签"
            disabled={busy}
          />
          <TagInput
            key={`cats:${loadId}`}
            label="分类"
            values={fm.categories}
            suggestions={categoryNames}
            onChange={(categories) => setField("categories", categories)}
            placeholder="添加分类"
            disabled={busy}
          />
        </div>

        <div className="admin-flags">
          <label>
            <input
              type="checkbox"
              checked={fm.isDraft}
              onChange={(e) => setField("isDraft", e.target.checked)}
              disabled={busy}
            />{" "}
            草稿
          </label>
          <label>
            <input
              type="checkbox"
              checked={fm.isPrivate}
              onChange={(e) => setField("isPrivate", e.target.checked)}
              disabled={busy}
            />{" "}
            私有
          </label>
          <label>
            <input
              type="checkbox"
              checked={fm.numbered}
              onChange={(e) => setField("numbered", e.target.checked)}
              disabled={busy}
            />{" "}
            编号
          </label>
        </div>

        <div className="admin-editor-shell">
          <MarkdownEditor value={body} onChange={onBodyChange} readOnly={loading} docId={loadId} />
        </div>

        <div className="admin-actions">
          <button
            type="button"
            className="admin-btn"
            onClick={() => save("draft")}
            disabled={busy || !fm.title.trim()}
          >
            {busy ? "保存中…" : "保存草稿"}
          </button>
          <button
            type="button"
            className="admin-btn primary"
            onClick={() => save("publish")}
            disabled={busy || !fm.title.trim()}
          >
            {busy ? "发布中…" : "发布"}
          </button>
        </div>
      </main>
    </div>
  );
}
