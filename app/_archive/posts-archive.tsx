import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArchiveList } from "@/components/archive/ArchiveList";
import { paginateArchive } from "@/lib/pagination";
import { getRequestContent } from "@/lib/server/content";

export const postsArchiveMetadata: Metadata = {
  title: "Blog",
  description: "All posts",
};

export async function PostsArchivePage({ pageNumber }: { pageNumber?: string }) {
  const content = await getRequestContent();
  const page = paginateArchive(content.posts, pageNumber);
  if (!page) notFound();
  return <ArchiveList {...page} />;
}
