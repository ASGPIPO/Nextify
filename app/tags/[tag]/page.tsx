import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAllPosts, getTags } from "@/lib/content";
import { formatDate } from "@/lib/format";
import {
  findTaxonomyTerm,
  hasTaxonomyTerm,
} from "@/lib/taxonomy";
import { isAdmin } from "@/lib/auth";
import { siteConfig } from "@/blog.config";
import { Pagination } from "@/components/Pagination";

export async function generateStaticParams() {
  const tags = getTags(false);
  return tags.map((term) => ({
    tag: encodeURIComponent(term.name),
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tag: string }>;
}): Promise<Metadata> {
  const admin = await isAdmin();
  const { tag } = await params;
  const decodedTag = decodeURIComponent(tag);
  const term = findTaxonomyTerm(getTags(admin), decodedTag);
  return { title: `#${term?.name ?? decodedTag}` };
}

export default async function TagPage({
  params,
  searchParams,
}: {
  params: Promise<{ tag: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const admin = await isAdmin();
  const { tag } = await params;
  const decoded = decodeURIComponent(tag);
  const term = findTaxonomyTerm(getTags(admin), decoded);
  if (!term) notFound();
  
  const { page } = await searchParams;
  const currentPage = Math.max(1, parseInt(page ?? "1", 10));
  
  const allPosts = (getAllPosts(admin)).filter((p) =>
    hasTaxonomyTerm(p.tags, decoded),
  );
  
  const postsPerPage = siteConfig.postsPerPage || 10;
  const totalPages = Math.ceil(allPosts.length / postsPerPage);
  const posts = allPosts.slice((currentPage - 1) * postsPerPage, currentPage * postsPerPage);
  return (
    <main id="main" className="archive">
      <h1>#{term.name}</h1>
      <div className="post-group">
        <ul>
          {posts.map((p) => (
            <li key={p.slug}>
              <Link className="link" href={`/posts/${p.slugSegments.join("/")}/`}>
                {p.title}
              </Link>
              <time dateTime={new Date(p.date).toISOString()}>{formatDate(p.date)}</time>
            </li>
          ))}
        </ul>
      </div>
      <Pagination currentPage={currentPage} totalPages={totalPages} />
    </main>
  );
}
