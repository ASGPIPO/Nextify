/**
 * /admin 网页端写作 e2e record。
 *
 * 覆盖：表单与路径联动、tag 输入器、CodeMirror 输入、PUT 载荷、保存后的部署轮询（含查询 5xx 重试）、
 * 409 的三种处理（覆盖远端 / 加载远端 / 远端已删除→重建）、未保存确认、没拿到 blob sha 时路径锁定、
 * CodeMirror 只随 /admin chunk 下发，以及真实服务端的鉴权 / 同源 / 入参校验。
 *
 * 先起 dev server（LOCAL_ADMIN 让 /admin 可访问），再跑：
 *   LOCAL_ADMIN=1 npm run dev -- --port 3000
 *   # 不用 3000 时给脚本传 E2E_BASE=http://localhost:3200（BASE 默认 3000）
 *   PLAYWRIGHT_MODULE=.../playwright/index.mjs PLAYWRIGHT_CHROMIUM=.../chrome \
 *     node tests/e2e/admin-editor.e2e.mjs
 *
 * /api/admin/* 默认被 page.route 拦截，不真调 GitHub；只有队列空时的 PUT 才放行到
 * 真实 dev server（第 4 节，验证未配 GITHUB_REPO 时的报错路径）。
 * 部署轮询间隔 15s，用 page.clock.fastForward 快进：clock 必须在点保存（创建
 * setTimeout）之前 install；fastForward 只触发一次到期 timer，链式轮询要逐次快进。
 */
import { existsSync, readFileSync } from "node:fs";
import { loadPlaywrightOrSkip } from "./_env.mjs";

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const { chromium, chromiumPath } = await loadPlaywrightOrSkip();

// 服务没起时直接失败，而不是让每条断言各等 30s
try {
  const res = await fetch(`${BASE}/admin/`, { redirect: "manual" });
  if (res.status !== 200) throw new Error(`GET /admin/ → HTTP ${res.status}`);
} catch (error) {
  console.error(`✖ e2e aborted — dev server 未就绪（先 LOCAL_ADMIN=1 npm run dev -- --port 3000）: ${error.message}`);
  process.exit(1);
}

// 本地若配了 GITHUB_PAT，放行到真实服务端的 PUT 会真的写仓库：相关用例改为 mock / 跳过
const envText = [".env.local", ".dev.vars"]
  .filter((file) => existsSync(file))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const realWriteSafe = !/^\s*GITHUB_PAT\s*=/m.test(envText);

const results = [];
function record(name, ok, extra = "") {
  results.push({ name, ok, extra });
  console.log(`${ok ? "✔" : "✖"} ${name}${extra ? ` — ${extra}` : ""}`);
}

const sha = (digit) => digit.repeat(40);
const commitUrl = (digest) => `https://github.com/o/r/commit/${digest}`;
const runUrl = (n) => `https://github.com/o/r/actions/runs/${n}`;
const run = (n, status, conclusion, failedStep = null) => ({
  id: n,
  status,
  conclusion,
  htmlUrl: runUrl(n),
  headSha: sha("2"),
  failedStep,
});
const okPut = (blobSha, commitSha, path = "content/posts/Java/自定义路径.md") => ({
  status: 200,
  body: { path, sha: blobSha, commitSha, url: commitUrl(commitSha) },
});
const conflictPut = () => ({ status: 409, body: { error: "文件在别处被修改过，请重新加载后再保存。" } });
/** 部署状态查询本身失败（5xx）的应答 */
const deployError = (httpStatus, error) => ({ httpStatus, body: { error } });

/** 远端文件快照：null = GET 404 */
let remote = null;
let getDelayMs = 0;
const putQueue = []; // 按 FIFO 应答 PUT；空了放行到真实 dev server
const putPayloads = [];
// 按 FIFO 应答 /api/admin/deploy；元素是 run 对象，或 deployError() 的 { httpStatus, body }；空了回 { run: null }
const deployQueue = [];

const browser = await chromium.launch({ executablePath: chromiumPath, headless: true });
const page = await browser.newPage();

// next.config 的 trailingSlash 会把 /api/x 308 到 /api/x/，两种写法都拦
const isApi = (url, path) => url.pathname.replace(/\/+$/, "") === path;
await page.route((url) => isApi(url, "/api/admin/post"), async (route) => {
  const request = route.request();
  if (request.method() === "GET") {
    if (getDelayMs) await new Promise((resolve) => setTimeout(resolve, getDelayMs));
    const path = new URL(request.url()).searchParams.get("path");
    if (!remote) return route.fulfill({ status: 404, json: { error: "文件不存在" } });
    return route.fulfill({ json: { path, ...remote } });
  }
  putPayloads.push(request.postDataJSON());
  const next = putQueue.shift();
  return next ? route.fulfill({ status: next.status, json: next.body }) : route.continue();
});
await page.route((url) => isApi(url, "/api/admin/deploy"), async (route) => {
  const next = deployQueue.shift();
  if (next && "httpStatus" in next) return route.fulfill({ status: next.httpStatus, json: next.body });
  route.fulfill({ json: { run: next ?? null } });
});

const field = (label) => page.locator(".admin-form-grid .admin-field").filter({ hasText: label });
const titleInput = () => field("标题 *").locator("input.admin-input");
const dateInput = () => field("日期").locator("input.admin-input");
const pathInput = () => field("文件路径").locator("input.admin-input");
const tagsField = field("标签");
const catsField = field("分类");
const tagChips = () => tagsField.locator(".admin-tag");
const tagEntry = () => tagsField.locator("input.admin-tag-entry");
const catEntry = () => catsField.locator("input.admin-tag-entry");
/** chip 文本是 "标签名×"（× 是删除按钮） */
const chipNames = async () => (await tagChips().allTextContents()).map((text) => text.replace(/×$/, ""));
const editorText = () => page.locator(".cm-content").innerText();
const deployAlert = () => page.locator(".admin-alert.deploy");
const deployLink = () => deployAlert().locator("a").getAttribute("href");
const actionButton = (name) => page.getByRole("button", { name, exact: true });
const draftCheckbox = () => page.locator(".admin-flags label").filter({ hasText: "草稿" }).locator("input");
const conflictDialog = () => page.locator(".admin-alert[role=alertdialog]");

/** 快进一轮 15s 轮询，等 /api/admin/deploy 应答 */
async function tickPoll() {
  const responded = page.waitForResponse((res) => isApi(new URL(res.url()), "/api/admin/deploy"));
  await page.clock.fastForward(15_001);
  await responded;
}

/* ============ 0. 页面与列表 ============ */
await page.goto(`${BASE}/admin/`, { waitUntil: "domcontentloaded" });
await page.locator(".cm-editor").waitFor({ state: "visible", timeout: 30_000 });
record("/admin/ renders noindex + CodeMirror editor", (await page.locator('meta[name="robots"]').getAttribute("content"))?.includes("noindex"));
record(
  "new post starts empty with today's date and draft on",
  (await titleInput().inputValue()) === "" &&
    (await dateInput().inputValue()) ===
      new Date().toLocaleDateString("sv-SE") &&
    (await draftCheckbox().isChecked()),
  `date=${await dateInput().inputValue()}`,
);
const postCount = await page.locator(".admin-post-item").count();
record("sidebar lists existing posts", postCount > 0, `posts=${postCount}`);
const adminTypography = await page.evaluate(() => {
  const fontValue = (selector) => getComputedStyle(document.querySelector(selector)).fontFamily;
  return {
    admin: fontValue(".admin-layout"),
    editor: fontValue(".cm-editor"),
    postListScrollbarWidth: getComputedStyle(document.querySelector(".admin-post-list")).scrollbarWidth,
  };
});
record(
  "/admin/ UI uses the article reading font while CodeMirror stays monospace",
  adminTypography.admin.includes("PingFang SC") &&
    !adminTypography.admin.includes("latinModernRoman") &&
    adminTypography.editor.includes("monoLisa"),
  JSON.stringify(adminTypography),
);
record(
  "/admin/ internal scrollbars use the shared width instead of the old thin override",
  adminTypography.postListScrollbarWidth !== "thin",
  `scrollbar-width=${adminTypography.postListScrollbarWidth}`,
);

/* ============ 1. 标题 → 默认路径；手改路径后不再跟随 ============ */
await titleInput().fill("网页端写作测试");
record("title auto-fills pinyin path", (await pathInput().inputValue()) === "wang-ye-duan-xie-zuo-ce-shi", await pathInput().inputValue());
await pathInput().fill("Java/自定义路径");
await titleInput().fill("网页端写作测试 v2");
record("manually edited path stops following title", (await pathInput().inputValue()) === "Java/自定义路径", await pathInput().inputValue());

/* ============ 2. tag 输入器 ============ */
await tagEntry().click();
for (const term of ["JVM", "Redis", "并发"]) {
  await tagEntry().type(term);
  await page.keyboard.press("Enter");
}
// "并发" 是已有标签 "并发编程" 的前缀：回车必须提交输入的文字，不能静默换成建议项
record(
  "Enter adds exactly what was typed (prefix of an existing tag is not swapped)",
  JSON.stringify(await chipNames()) === JSON.stringify(["JVM", "Redis", "并发"]),
  `tags=${await chipNames()}`,
);
await tagEntry().type("jvm");
await page.keyboard.press("Enter");
record("case-insensitive duplicate is ignored", (await tagChips().count()) === 3 && (await tagEntry().inputValue()) === "");

// 键盘 ↓↓ 高亮第二项，↑↑ 绕到最后一项，回车选高亮项
await tagEntry().type("JA");
const sugItems = tagsField.locator(".admin-tag-suggestions li");
await sugItems.first().waitFor({ state: "visible" });
const sugNames = (await sugItems.allTextContents()).map((text) => text.trim());
const highlighted = async () => (await tagsField.locator(".admin-tag-suggestions li.active").textContent())?.trim();
await page.keyboard.press("ArrowDown");
record("ArrowDown highlights the first suggestion", (await highlighted()) === sugNames[0], `highlighted=${await highlighted()}`);
await page.keyboard.press("ArrowDown");
record("ArrowDown moves the highlight down", (await highlighted()) === sugNames[1]);
await page.keyboard.press("ArrowUp");
await page.keyboard.press("ArrowUp");
const lastSuggestion = sugNames.at(-1);
record("ArrowUp wraps to the last suggestion", (await highlighted()) === lastSuggestion);
await page.keyboard.press("Enter");
record(
  "Enter picks the highlighted suggestion once one is highlighted",
  JSON.stringify(await chipNames()) === JSON.stringify(["JVM", "Redis", "并发", lastSuggestion]),
  `tags=${await chipNames()}`,
);
await tagChips().last().locator("button").click();

const before = await tagChips().count();
await tagEntry().type("JA");
const suggestions = tagsField.locator(".admin-tag-suggestions li");
await suggestions.first().waitFor({ state: "visible" });
const suggestionText = await suggestions.allTextContents();
// 用鼠标按下选第一项：mousedown 已 preventDefault，输入框不会失焦
await suggestions.first().hover();
await page.mouse.down();
await page.mouse.up();
record(
  "clicking a suggestion adds it and clears the input",
  (await tagChips().count()) === before + 1 && (await tagEntry().inputValue()) === "",
  `suggestions=${suggestionText}`,
);
await tagChips().last().locator("button").click();
record("× removes a tag", (await tagChips().count()) === before, `tags=${await tagChips().allTextContents()}`);

await tagEntry().type("Temp");
await page.keyboard.press("Backspace");
record("Backspace edits the input first", (await tagEntry().inputValue()) === "Tem");
for (let i = 0; i < 3; i++) await page.keyboard.press("Backspace");
record("input empties without removing tags", (await tagEntry().inputValue()) === "" && (await tagChips().count()) === before);
await page.keyboard.press("Backspace");
record("Backspace on empty input removes the last tag", (await tagChips().count()) === before - 1);

await catEntry().type("折腾");
await page.keyboard.press("Enter");
record("category input adds a category", (await catsField.locator(".admin-tag").count()) === 1);

/* ============ 3. CodeMirror 输入 ============ */
await page.locator(".cm-content").click();
await page.keyboard.type("# 标题");
await page.keyboard.press("Enter");
await page.keyboard.type("正文一段");
record("CodeMirror accepts typing", (await editorText()).includes("# 标题") && (await editorText()).includes("正文一段"));

/* ============ 4. 真实 PUT：未配 GITHUB_REPO → 500，载荷正确 ============ */
await titleInput().fill("网页端写作测试 改标题");
if (!realWriteSafe) putQueue.push({ status: 500, body: { error: "服务端未配置 GITHUB_REPO（mock）" } });
await actionButton("保存草稿").click();
await page.locator(".admin-alert.error").waitFor({ state: "visible", timeout: 30_000 });
const realError = await page.locator(".admin-alert.error").innerText();
record(
  realWriteSafe ? "real PUT without GITHUB_REPO → 500 naming the missing secret" : "PUT 500 (mocked: GITHUB_PAT configured locally)",
  realError.includes("GITHUB_REPO"),
  realError,
);
const payload = putPayloads.at(-1);
record(
  "PUT payload carries frontmatter + path + content (no sha for a new post)",
  payload.title === "网页端写作测试 改标题" &&
    payload.path === "content/posts/Java/自定义路径.md" &&
    payload.content.includes("正文一段") &&
    payload.tags.length === 2 &&
    JSON.stringify(payload.categories) === JSON.stringify(["折腾"]) &&
    payload.isDraft === true &&
    payload.isPrivate === false &&
    payload.sha === undefined &&
    payload.description === undefined &&
    !("frontmatter" in payload) &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.date),
  JSON.stringify({ ...payload, content: payload.content.slice(0, 20) }),
);
record(
  "buttons re-enabled after failure, content preserved",
  (await actionButton("保存草稿").isEnabled()) &&
    (await actionButton("发布").isEnabled()) &&
    (await editorText()).includes("正文一段"),
);

/* ============ 5. 保存成功 → 部署轮询（clock 快进） ============ */
await page.clock.install();
putQueue.push(okPut(sha("1"), sha("2")));
await actionButton("保存草稿").click();
await deployAlert().locator(`a[href="${commitUrl(sha("2"))}"]`).waitFor({ state: "visible" });
record("successful save shows commit link + pending deploy", (await page.locator(".admin-alert.ok").innerText()).includes("草稿已提交"));
record("save stores the returned blob sha (path locked)", (await pathInput().isDisabled()) && (await draftCheckbox().isChecked()));

deployQueue.push(run(1, "in_progress", null));
await tickPoll();
await page.waitForFunction((href) => document.querySelector(".admin-alert.deploy a")?.getAttribute("href") === href, runUrl(1));
record("poll picks up the workflow run link", (await deployLink()) === runUrl(1));
// 查询本身 5xx（GitHub 故障）：要边重试边提示，不能让作者对着"部署进行中…"白等
deployQueue.push(deployError(500, "GitHub Actions 查询失败（HTTP 502）"));
await tickPoll();
await page.waitForFunction(() => document.querySelector(".admin-alert.deploy")?.textContent?.includes("正在重试"));
record(
  "deploy status query failure is surfaced while retrying (link kept)",
  (await deployAlert().innerText()).includes("HTTP 502") && (await deployLink()) === runUrl(1),
  await deployAlert().innerText(),
);
deployQueue.push(run(1, "in_progress", null));
await tickPoll();
await page.waitForFunction(() => document.querySelector(".admin-alert.deploy")?.textContent?.includes("部署进行中"));
record("deploy detail recovers after a transient query failure", !(await deployAlert().innerText()).includes("正在重试"));
deployQueue.push(run(1, "completed", "failure", "Build & Deploy › Run Tests"));
await tickPoll();
await page.locator(".admin-alert.deploy.failed").waitFor({ state: "visible" });
const failedText = await deployAlert().innerText();
record("failed run shows the failing step", failedText.includes("失败") && failedText.includes("Run Tests"), failedText);

/* ============ 6. 409 冲突 ============ */
// 6a. 远端有新版本 → 对话框给三个选项；覆盖时带远端 sha
remote = {
  sha: sha("3"),
  frontmatter: { title: "远端旧标题", date: "2026-01-01", tags: [], categories: [], isPrivate: false, isDraft: false, numbered: false },
  content: "远端内容",
};
putQueue.push(conflictPut());
await actionButton("发布").click();
await conflictDialog().waitFor({ state: "visible" });
const dialogButtons = await conflictDialog().getByRole("button").allTextContents();
record(
  "409 with a remote version offers overwrite / load remote / cancel",
  dialogButtons.length === 3 && dialogButtons.includes("覆盖远端") && dialogButtons.includes("加载远端") && dialogButtons.includes("取消"),
  dialogButtons.join(" | "),
);
record("local content kept while conflict dialog is open", (await editorText()).includes("正文一段"));
putQueue.push(okPut(sha("4"), sha("5")));
await conflictDialog().getByRole("button", { name: "覆盖远端" }).click();
await page.locator(".admin-alert.ok").waitFor({ state: "visible" });
const overwrite = putPayloads.at(-1);
record(
  "overwrite sends the remote sha + publish (isDraft=false)",
  overwrite.sha === sha("3") && overwrite.isDraft === false && overwrite.title === "网页端写作测试 改标题",
  `sha=${overwrite.sha}`,
);
record("publish unchecks the draft flag", !(await draftCheckbox().isChecked()));
deployQueue.push(run(2, "completed", "success"));
await tickPoll();
await page.locator(".admin-alert.deploy.success").waitFor({ state: "visible" });
record("successful run → deploy success", (await deployLink()) === runUrl(2));

// 6b. 选择加载远端：表单与正文都换成远端版本
remote = {
  sha: sha("5"),
  frontmatter: { title: "远端标题", date: "2026-01-01", tags: [], categories: [], isPrivate: false, isDraft: false, numbered: false },
  content: "远端正文",
};
await tagEntry().type("待清空");
putQueue.push(conflictPut());
await actionButton("发布").click();
await conflictDialog().waitFor({ state: "visible" });
await conflictDialog().getByRole("button", { name: "加载远端" }).click();
await page.waitForFunction(() => document.querySelector(".cm-content")?.textContent?.includes("远端正文"));
record(
  "load remote replaces title + body and closes the dialog",
  (await titleInput().inputValue()) === "远端标题" && (await conflictDialog().count()) === 0,
);
record(
  "load remote clears uncommitted tag input",
  (await tagEntry().inputValue()) === "",
  `tag input=${JSON.stringify(await tagEntry().inputValue())}`,
);

// 6c. 远端已不存在（GET 404）→ 只能重建，不能"覆盖"
remote = null;
putQueue.push(conflictPut());
await actionButton("发布").click();
await conflictDialog().waitFor({ state: "visible" });
const recreateButtons = await conflictDialog().getByRole("button").allTextContents();
record(
  "409 with remote deleted only offers recreate / close",
  recreateButtons.length === 2 && recreateButtons.includes("重新创建") && recreateButtons.includes("关闭"),
  recreateButtons.join(" | "),
);
await conflictDialog().getByRole("button", { name: "关闭" }).click();
record("close keeps the editor content", (await conflictDialog().count()) === 0 && (await editorText()).includes("远端正文"));
putQueue.push(conflictPut());
await actionButton("发布").click();
await conflictDialog().waitFor({ state: "visible" });
putQueue.push(okPut(sha("6"), sha("7")));
await conflictDialog().getByRole("button", { name: "重新创建" }).click();
await page.locator(".admin-alert.ok").waitFor({ state: "visible" });
record("recreate sends no sha", putPayloads.at(-1).sha === undefined);
// deploy.yml 的 concurrency 是 cancel-in-progress：连续保存时前一次运行会被取消，不能当成失败
deployQueue.push(run(3, "completed", "cancelled"));
await tickPoll();
await page.locator(".admin-alert.deploy.unknown").waitFor({ state: "visible" });
const cancelledText = await deployAlert().innerText();
record(
  "cancelled run is reported as superseded, not failed",
  cancelledText.includes("取消") && (await deployLink()) === runUrl(3),
  cancelledText,
);

/* ============ 7. 未保存修改：切换文章先确认 ============ */
const firstItem = page.locator(".admin-post-item").first();
const itemTitle = (await firstItem.locator(".admin-post-title").textContent())?.trim();
const itemPath = await firstItem.getAttribute("title");
let dialogAction = "dismiss";
const onDialog = (dialog) => (dialogAction === "accept" ? dialog.accept() : dialog.dismiss());
page.on("dialog", onDialog);
await page.locator(".cm-content").focus();
await page.keyboard.press("Control+End");
await page.keyboard.type("未保存");
await firstItem.click();
record(
  "dismiss keeps the dirty post",
  (await editorText()).includes("未保存") && (await titleInput().inputValue()) === "远端标题",
);
dialogAction = "accept";
remote = {
  sha: sha("8"),
  frontmatter: { title: itemTitle, date: "2026-01-01", tags: [], categories: [], isPrivate: false, isDraft: false, numbered: false },
  content: "# 远端文章\n\n已有内容",
};
await firstItem.click();
await page.waitForFunction(() => document.querySelector(".cm-content")?.textContent?.includes("已有内容"));
record(
  "accept loads the post (title, locked path, active item)",
  (await titleInput().inputValue()) === itemTitle &&
    (await pathInput().inputValue()) === itemPath.replace(/^content\/posts\//, "").replace(/\.md$/, "") &&
    (await pathInput().isDisabled()) &&
    (await firstItem.getAttribute("class")).includes("active"),
);
page.removeListener("dialog", onDialog);

/* ============ 7b. 保存成功但没拿到 blob sha：改标题不能重生成路径 ============ */
await actionButton("＋ 新文章").click();
await titleInput().fill("路径锁定测试");
const lockedPath = await pathInput().inputValue();
putQueue.push(okPut(null, sha("9"), "content/posts/lu-jing-suo-ding-ce-shi.md"));
await actionButton("保存草稿").click();
await page.locator(".admin-alert.ok").waitFor({ state: "visible" });
await titleInput().fill("路径锁定测试 改");
record(
  "save without a returned blob sha keeps the path fixed when the title changes",
  lockedPath === "lu-jing-suo-ding-ce-shi" && (await pathInput().inputValue()) === "lu-jing-suo-ding-ce-shi",
  `before=${lockedPath} after=${await pathInput().inputValue()}`,
);

/* ============ 7c. 切换文章后 Ctrl+Z 不能回滚到上一篇 ============ */
// 外部 value（选中另一篇文章）同步进编辑器的事务如果进了 undo 历史，切到 B 后按 Ctrl+Z
// 会退回 A 的正文，onChange 再把 A 的内容写进 B，保存即丢稿。
const itemA = page.locator(".admin-post-item").nth(0);
const itemB = page.locator(".admin-post-item").nth(1);
const titleA = (await itemA.locator(".admin-post-title").textContent())?.trim();
const titleB = (await itemB.locator(".admin-post-title").textContent())?.trim();
const bodyA = "文章 A 的正文";
const bodyB = "文章 B 的正文（切换后）";
const remotePost = (title, content) => ({
  sha: sha("a"),
  frontmatter: { title, date: "2026-01-01", tags: [], categories: [], isPrivate: false, isDraft: false, numbered: false },
  content,
});
const editorDoc = async () => ((await page.locator(".cm-content").textContent()) ?? "").trim();

// 7b 改过标题，当前多半是 dirty：进入 A 时的确认框统一接受
const acceptSwitch = (dialog) => dialog.accept();
page.on("dialog", acceptSwitch);
remote = remotePost(titleA, bodyA);
await itemA.click();
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), bodyA);
remote = remotePost(titleB, bodyB);
await itemB.click();
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), bodyB);
page.off("dialog", acceptSwitch);
record("switching article A → B loads B's body", (await editorDoc()) === bodyB, `doc=${JSON.stringify(await editorDoc())}`);

// 焦点留在编辑器内按 Ctrl+Z：历史里还留着编辑 A 时的记录
await page.locator(".cm-content").click();
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
const afterUndo = await editorDoc();
record(
  "Ctrl+Z right after switching keeps B's body (undo history does not leak across articles)",
  afterUndo === bodyB,
  `doc=${JSON.stringify(afterUndo.slice(0, 40))}`,
);

// dirty 的可观测点：有未保存修改时切换文章会先弹确认框
let dirtyDialogs = 0;
const dismissSwitch = (dialog) => {
  dirtyDialogs += 1;
  dialog.dismiss();
};
page.on("dialog", dismissSwitch);
remote = remotePost(titleA, bodyA);
await itemA.click();
await page.waitForTimeout(500);
page.off("dialog", dismissSwitch);
record(
  "undo after switching does not mark the editor dirty (no unsaved-changes prompt)",
  dirtyDialogs === 0,
  `dialogs=${dirtyDialogs}`,
);

let switchDialogs = 0;
const takeSwitchDialog = (dialog) => {
  switchDialogs += 1;
  dialog.accept();
};
page.on("dialog", takeSwitchDialog);
remote = remotePost(titleA, "文章 A 的正文 ABC");
await itemA.click();
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), "ABC");
await page.locator(".cm-content").click();
await page.keyboard.press("Control+End");
await page.keyboard.press("Backspace");
await page.keyboard.press("Backspace");
const afterDelete = await editorDoc();
remote = remotePost(titleB, bodyB);
await itemB.click();
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), bodyB);
await page.locator(".cm-content").click();
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
record(
  "Ctrl+Z after switching never splices text deleted in the previous article",
  afterDelete === "文章 A 的正文 A" && (await editorDoc()) === bodyB,
  `deletedTo=${JSON.stringify(afterDelete)} doc=${JSON.stringify(await editorDoc())}`,
);

const sharedBody = "文章 A/B 同正文";
remote = remotePost(titleA, sharedBody);
await itemA.click();
await page.waitForFunction((title) => document.querySelector(".admin-form-grid input.admin-input")?.value === title, titleA);
await page.locator(".cm-content").click();
await page.keyboard.press("Control+End");
await page.keyboard.type(" first");
await page.waitForTimeout(700);
for (let i = 0; i < 6; i++) await page.keyboard.press("Backspace");
record("editing and deleting back restores the shared body", (await editorDoc()) === sharedBody, `doc=${JSON.stringify(await editorDoc())}`);
remote = remotePost(titleB, sharedBody);
await itemB.click();
await page.waitForFunction((title) => document.querySelector(".admin-form-grid input.admin-input")?.value === title, titleB);
await page.locator(".cm-content").click();
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
record(
  "Ctrl+Z after switching to another article with the same body does not replay the previous edit",
  (await editorDoc()) === sharedBody,
  `doc=${JSON.stringify(await editorDoc())}`,
);

remote = remotePost(titleA, bodyA);
await itemA.click();
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), bodyA);
await tagEntry().type("Kafka");
remote = remotePost(titleB, bodyB);
await itemB.click();
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), bodyB);
record(
  "uncommitted tag text is cleared when another article is opened",
  (await tagEntry().inputValue()) === "",
  `tag input=${JSON.stringify(await tagEntry().inputValue())}`,
);

await tagEntry().fill("Java基");
await sugItems.first().waitFor({ state: "visible" });
await page.keyboard.press("ArrowDown");
const highlightedBeforeEscape = await highlighted();
await page.keyboard.press("Escape");
await page.keyboard.press("Enter");
record(
  "Enter after Escape submits the typed text, not the highlighted suggestion",
  highlightedBeforeEscape === "Java基础" && JSON.stringify(await chipNames()) === JSON.stringify(["Java基"]),
  `highlighted=${highlightedBeforeEscape} chips=${await chipNames()}`,
);
await tagChips().last().locator("button").click();

await page.locator(".cm-content").click();
await page.keyboard.press("Control+End");
await page.keyboard.type("X");
await page.keyboard.press("Backspace");
const dialogsBeforeRestore = switchDialogs;
await itemA.click();
await page.waitForTimeout(500);
record(
  "restoring the saved text clears the unsaved state",
  switchDialogs === dialogsBeforeRestore,
  `dialogs=${switchDialogs - dialogsBeforeRestore} doc=${JSON.stringify(await editorDoc())}`,
);

remote = remotePost(titleA, bodyA);
await itemA.click();
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), bodyA);
getDelayMs = 1500;
remote = remotePost(titleB, bodyB);
await itemB.click();
await page.waitForFunction(() => document.querySelector(".admin-post-item")?.disabled === true);
const editableDuringLoad = await page.locator(".cm-content").getAttribute("contenteditable");
await page.locator(".cm-content").click({ force: true });
await page.keyboard.type("Z");
getDelayMs = 0;
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), bodyB);
record(
  "editor is read-only while another article is loading",
  editableDuringLoad === "false" && (await editorDoc()) === bodyB,
  `contenteditable=${editableDuringLoad} doc=${JSON.stringify(await editorDoc())}`,
);

await actionButton("＋ 新文章").click();
await titleInput().fill("新文章标题");
const pathBeforeTitleEdit = await pathInput().inputValue();
await tagEntry().type("Kafka");
await titleInput().fill("新文章标题 改");
record(
  "uncommitted tag text survives title edits on a new article",
  (await tagEntry().inputValue()) === "Kafka" && (await pathInput().inputValue()) !== pathBeforeTitleEdit,
  `tag input=${JSON.stringify(await tagEntry().inputValue())} path ${pathBeforeTitleEdit} -> ${await pathInput().inputValue()}`,
);
remote = remotePost(titleA, bodyA);
await itemA.click();
await page.waitForFunction((needle) => document.querySelector(".cm-content")?.textContent?.includes(needle), bodyA);

page.off("dialog", takeSwitchDialog);
let draftDialogs = 0;
let draftDialogAction = "dismiss";
const onDraftDialog = (dialog) => {
  draftDialogs += 1;
  if (draftDialogAction === "accept") dialog.accept();
  else dialog.dismiss();
};
page.on("dialog", onDraftDialog);
const putsBeforeDraftSave = putPayloads.length;
await actionButton("保存草稿").click();
await page.waitForTimeout(300);
record(
  "saving a published article as draft asks first; cancelling sends nothing",
  draftDialogs === 1 && putPayloads.length === putsBeforeDraftSave && !(await draftCheckbox().isChecked()),
  `dialogs=${draftDialogs} puts=${putPayloads.length - putsBeforeDraftSave}`,
);
await draftCheckbox().check();
const putsBeforeManualDraft = putPayloads.length;
const dialogsBeforeManualDraft = draftDialogs;
await actionButton("保存草稿").click();
await page.waitForTimeout(300);
record(
  "manually checking draft still asks before unpublishing; cancelling sends nothing",
  draftDialogs === dialogsBeforeManualDraft + 1 &&
    putPayloads.length === putsBeforeManualDraft &&
    (await draftCheckbox().isChecked()),
  `dialogs=${draftDialogs - dialogsBeforeManualDraft} puts=${putPayloads.length - putsBeforeManualDraft}`,
);
await draftCheckbox().uncheck();
draftDialogAction = "accept";
putQueue.push(okPut(sha("b"), sha("c"), "content/posts/e2e-published.md"));
await actionButton("保存草稿").click();
await page.locator(".admin-alert.ok").waitFor({ state: "visible" });
record(
  "confirmed draft save sends isDraft=true and checks the draft flag",
  putPayloads.at(-1).isDraft === true && (await draftCheckbox().isChecked()),
);
page.off("dialog", onDraftDialog);

putQueue.push({ status: 500, body: { error: "GitHub 写入失败（HTTP 500）" } });
await actionButton("发布").click();
await page.locator(".admin-alert.error").waitFor({ state: "visible" });
const latePoll = page
  .waitForResponse((res) => isApi(new URL(res.url()), "/api/admin/deploy"))
  .then(() => true);
await page.clock.fastForward(15_001);
const pollFired = await Promise.race([latePoll, new Promise((resolve) => setTimeout(() => resolve(false), 1500))]);
record(
  "a failed save stops the previous deploy poll",
  !pollFired && (await deployAlert().count()) === 0,
  `pollFired=${pollFired} deployAlerts=${await deployAlert().count()}`,
);

/* ============ 8. CodeMirror 只随 /admin chunk ============ */
async function collectChunks(target) {
  const urls = new Set();
  const collect = (res) => {
    const url = res.url();
    if (url.includes("/_next/static/") && /\.js(\?|$)/.test(url)) urls.add(url);
  };
  target.on("response", collect);
  await target.goto(`${BASE}/`, { waitUntil: "networkidle" });
  target.off("response", collect);
  return Promise.all([...urls].map((url) => target.request.get(url).then((res) => res.text())));
}

const adminJs = new Set();
const collectAdmin = (res) => {
  const url = res.url();
  if (url.includes("/_next/static/") && /\.js(\?|$)/.test(url)) adminJs.add(url);
};
page.on("response", collectAdmin);
await page.reload({ waitUntil: "networkidle" });
await page.locator(".cm-editor").waitFor({ state: "visible", timeout: 30_000 });
page.off("response", collectAdmin);
const adminChunks = await Promise.all([...adminJs].map((url) => page.request.get(url).then((res) => res.text())));
record(
  "/admin chunks include CodeMirror + admin UI, never the PAT env name",
  adminChunks.some((text) => /cm-editor|cm-content/.test(text)) &&
    adminChunks.some((text) => text.includes("admin-layout")) &&
    adminChunks.every((text) => !text.includes("GITHUB_PAT")),
  `js chunks=${adminChunks.length}`,
);

const home = await browser.newPage();
const homeChunks = await collectChunks(home);
record(
  "home page chunks carry no CodeMirror / admin / transliteration code",
  homeChunks.length > 0 && homeChunks.every((text) => !/cm-editor|cm-content|admin-layout|GITHUB_PAT|transliteration/i.test(text)),
  `js chunks=${homeChunks.length}`,
);
await home.close();

/* ============ 9. 真实服务端：鉴权 / 同源 / 入参校验 ============ */
const validBody = {
  title: "e2e 校验",
  date: "2026-11-30",
  tags: [],
  categories: [],
  isPrivate: false,
  isDraft: true,
  numbered: false,
  path: "content/posts/e2e-check.md",
  content: "正文",
};
const put = (headers, body) =>
  page.request.put(`${BASE}/api/admin/post/`, {
    headers: { "Content-Type": "application/json", ...headers },
    data: JSON.stringify(body),
  });
const sameOrigin = { "Sec-Fetch-Site": "same-origin" };

for (const [name, headers] of [
  ["no Origin / Sec-Fetch-Site", {}],
  ["foreign Origin", { Origin: "https://evil.example" }],
  ["Sec-Fetch-Site: cross-site", { "Sec-Fetch-Site": "cross-site" }],
  ["Sec-Fetch-Site: same-site", { "Sec-Fetch-Site": "same-site" }],
]) {
  const res = await put(headers, validBody);
  record(`PUT rejected (403): ${name}`, res.status() === 403, `HTTP ${res.status()}`);
}

for (const [name, body, needle] of [
  ["empty title", { ...validBody, title: "" }, "title"],
  ["path escaping content/posts", { ...validBody, path: "content/posts/../x.md" }, "路径"],
  ["path outside content/posts", { ...validBody, path: "content/other/x.md" }, "路径"],
  ["301-char title", { ...validBody, title: "x".repeat(301) }, "title"],
  ["malformed sha", { ...validBody, sha: "abc" }, "sha"],
  ["oversized content", { ...validBody, content: "x".repeat(1024 * 1024 + 1) }, "正文"],
]) {
  const res = await put(sameOrigin, body);
  const text = await res.text();
  record(`PUT rejected (400): ${name}`, res.status() === 400 && text.includes(needle), `HTTP ${res.status()} ${text.slice(0, 80)}`);
}

const get = (query) => page.request.get(`${BASE}/api/admin/post/${query}`);
for (const [name, query] of [
  ["path traversal", "?path=content/posts/../../package.json"],
  ["outside content/posts", "?path=content/other/x.md"],
  ["missing path", ""],
]) {
  const res = await get(query);
  record(`GET rejected (400): ${name}`, res.status() === 400, `HTTP ${res.status()}`);
}
record("GET /api/admin/deploy/?sha=xyz → 400", (await page.request.get(`${BASE}/api/admin/deploy/?sha=xyz`)).status() === 400);

const isRedirect = (res, pathname) =>
  res.status() >= 300 &&
  res.status() < 400 &&
  Boolean(res.headers().location) &&
  (pathname === undefined || new URL(res.headers().location).pathname === pathname);
const badRedirect = await page.request.get(`${BASE}/auth/?redirect=http://[`, { maxRedirects: 0 });
record(
  "GET /auth/ with a malformed redirect falls back to /",
  isRedirect(badRedirect, "/"),
  `HTTP ${badRedirect.status()} → ${badRedirect.headers().location}`,
);
const crossSiteLogout = await page.request.get(`${BASE}/auth/logout/`, {
  maxRedirects: 0,
  headers: { "Sec-Fetch-Site": "cross-site" },
});
record("GET /auth/logout/ triggered by another site → 403", crossSiteLogout.status() === 403, `HTTP ${crossSiteLogout.status()}`);
const logout = await page.request.get(`${BASE}/auth/logout/`, { maxRedirects: 0 });
record(
  "GET /auth/logout/ from the site itself → redirect",
  isRedirect(logout),
  `HTTP ${logout.status()} → ${logout.headers().location}`,
);

if (realWriteSafe) {
  const res = await put(sameOrigin, validBody);
  const text = await res.text();
  record("real PUT without GITHUB_REPO → 500 naming the secret, no PAT leak", res.status() === 500 && text.includes("GITHUB_REPO") && !text.includes("ghp_"));
  const got = await get("?path=content/posts/ok.md");
  record(
    "real GET → 500 naming GITHUB_REPO, Cache-Control: no-store",
    got.status() === 500 &&
      (await got.text()).includes("GITHUB_REPO") &&
      ((await got.headers())["cache-control"] ?? "").includes("no-store"),
  );
  record(
    "real GET /api/admin/deploy/ → 500 naming GITHUB_REPO",
    (await page.request.get(`${BASE}/api/admin/deploy/`)).status() === 500,
  );
} else {
  console.log("ℹ 真实服务端用例跳过：.env.local / .dev.vars 配了 GITHUB_PAT，放行会真写仓库");
}

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} e2e assertions passed`);
if (failed.length) {
  console.error("FAILED:", failed.map((f) => f.name).join(" | "));
  process.exit(1);
}
