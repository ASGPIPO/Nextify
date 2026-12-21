import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/server/auth";
import { previewContent } from "@/lib/server/content";
import AdminEditor, { type AdminPostSummary } from "./_components/AdminEditor";
import "./admin.css";

export const metadata: Metadata = {
  title: "写作",
  robots: { index: false, follow: false },
};

// 列表含草稿 / 私有文章标题，绝不能在构建期预渲染成公开静态页
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  // 未登录 / 非 admin 一律 404，不暴露后台存在
  if (!(await isAdmin())) notFound();

  const posts: AdminPostSummary[] = previewContent.posts.map((p) => ({
    path: p.path,
    title: p.title,
    date: p.date,
    isDraft: p.isDraft,
    isPrivate: p.isPrivate,
  }));
  // 新文章默认日期用服务器本地时区生成，经 props 传下去保证 SSR/CSR 一致
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  return (
    <AdminEditor
      posts={posts}
      tags={previewContent.terms.tags}
      categories={previewContent.terms.categories}
      today={today}
    />
  );
}
