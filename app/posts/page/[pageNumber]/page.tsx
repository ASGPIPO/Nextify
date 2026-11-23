import { PostsArchivePage, postsArchiveMetadata } from "@/app/_archive/posts-archive";
import { archivePageParams } from "@/lib/pagination";
import { publishedContent } from "@/lib/server/content";

export const metadata = postsArchiveMetadata;

export function generateStaticParams() {
  return archivePageParams(publishedContent.posts.length);
}

export default async function ArchivePaginatedPage({
  params,
}: {
  params: Promise<{ pageNumber: string }>;
}) {
  const { pageNumber } = await params;
  return <PostsArchivePage pageNumber={pageNumber} />;
}
