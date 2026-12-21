import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostLayout } from "@/components/article/PostLayout";
import { ARTICLE_UI, getRequestContent, publishedContent } from "@/lib/server/content";

type PostPageProps = { params: Promise<{ slug: string[] }> };

export function generateStaticParams() {
  return publishedContent.posts.map(({ slugSegments }) => ({ slug: slugSegments }));
}

async function readPost(params: PostPageProps["params"]) {
  const { slug } = await params;
  const content = await getRequestContent();
  return { post: content.getPost(slug), pathSlug: slug.join("/") };
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { post } = await readPost(params);
  return post ? { title: post.title, description: post.description } : {};
}

export default async function PostPage({ params }: PostPageProps) {
  const { post, pathSlug } = await readPost(params);
  if (!post) notFound();
  return <PostLayout post={post} pathSlug={pathSlug} uiAssets={post.hasUi ? ARTICLE_UI : ""} />;
}
