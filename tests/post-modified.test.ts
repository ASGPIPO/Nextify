import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

test("post modification date excludes imports and pure renames, including Chinese paths", async () => {
  assert.ok(existsSync("scripts/post-modified.ts"), "article modification date reader must exist");
  const { getPostModifiedAt } = await import("../scripts/post-modified.ts");
  const dir = await mkdtemp(path.join(os.tmpdir(), "blog-modified-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir });
  const commit = (date: string) => execFileSync("git", ["commit", "-m", "article change"], {
    cwd: dir,
    env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
  });

  try {
    git("init", "-q");
    git("config", "user.name", "Blog Test");
    git("config", "user.email", "blog-test@example.com");
    const file = path.join(dir, "文章 [草稿].md");
    await writeFile(file, "Original article\n");
    git("add", ".");
    commit("2026-09-01T10:00:00+08:00");
    assert.equal(await getPostModifiedAt(file, dir), undefined);

    await writeFile(file, "Revised article\n");
    git("add", ".");
    commit("2026-09-05T11:00:00+08:00");
    await writeFile(path.join(dir, "README.md"), "Unrelated site change\n");
    git("add", ".");
    commit("2026-09-09T12:00:00+08:00");
    assert.equal(await getPostModifiedAt(file, dir), "2026-09-05T11:00:00+08:00");

    const renamed = path.join(dir, "文章改名.md");
    git("mv", file, renamed);
    commit("2026-09-10T12:00:00+08:00");
    assert.equal(await getPostModifiedAt(renamed, dir), "2026-09-05T11:00:00+08:00");
    await writeFile(renamed, "Revised article after rename\n");
    git("add", ".");
    commit("2026-09-11T12:00:00+08:00");
    assert.equal(await getPostModifiedAt(renamed, dir), "2026-09-11T12:00:00+08:00");

    await writeFile(renamed, "Article paragraph\n".repeat(20));
    git("add", ".");
    commit("2026-09-12T12:00:00+08:00");
    const editedRename = path.join(dir, "文章改名并修改.md");
    git("mv", renamed, editedRename);
    await writeFile(editedRename, "Article paragraph\n".repeat(20) + "New paragraph\n");
    git("add", ".");
    commit("2026-09-13T12:00:00+08:00");
    assert.equal(await getPostModifiedAt(editedRename, dir), "2026-09-13T12:00:00+08:00");
    assert.equal(await getPostModifiedAt(path.join(dir, "new.md"), dir), undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("content without Git history has no invented modification date", async () => {
  assert.ok(existsSync("scripts/post-modified.ts"), "article modification date reader must exist");
  const { getPostModifiedAt } = await import("../scripts/post-modified.ts");
  const dir = await mkdtemp(path.join(os.tmpdir(), "blog-no-history-"));
  try {
    const file = path.join(dir, "article.md");
    await writeFile(file, "Article\n");
    assert.equal(await getPostModifiedAt(file, dir), undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
