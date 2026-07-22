import { notFound } from "next/navigation";
import type { Metadata, ResolvingMetadata } from "next";
import { getAllPosts, getPostBySlug, getAdjacentPosts } from "@/lib/content";
import { readingTime } from "@/lib/format";
import { PostLayout } from "@/components/PostLayout";
import { isAdmin } from "@/lib/auth";
export async function generateStaticParams() {
  const posts = getAllPosts(false);
  return posts.map((post) => ({
    slug: post.slugSegments,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const admin = await isAdmin();
  const post = getPostBySlug(slug, admin);
  if (!post) return {};
  return { title: post.title, description: post.description };
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const admin = await isAdmin();
  const post = getPostBySlug(slug, admin);
  if (!post) notFound();
  
  // HTML is pre-rendered at build time (see scripts/build-content.ts)
  const html = post.html;
  const { prev, next } = getAdjacentPosts(slug, admin);
  // Words are counted at build time to avoid including raw markdown in bundle
  return (
    <PostLayout
      post={{ title: post.title, date: post.date, tags: post.tags }}
      words={post.words}
      readingMins={readingTime(post.words)}
      prev={prev}
      next={next}
      toc={post.toc}
      html={html}
    />
  );
}
