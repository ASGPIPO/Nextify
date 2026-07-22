import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAllPosts, getCategories } from "@/lib/content";
import { formatDate } from "@/lib/format";
import {
  findTaxonomyTerm,
  hasTaxonomyTerm,
} from "@/lib/taxonomy";
import { isAdmin } from "@/lib/auth";
import { siteConfig } from "@/blog.config";
import { Pagination } from "@/components/Pagination";

export async function generateStaticParams() {
  const allTerms = getCategories(false);
  const allPosts = getAllPosts(false);
  const postsPerPage = siteConfig.postsPerPage || 10;
  
  const paths: { category: string; pageNumber: string }[] = [];
  for (const term of allTerms) {
    const termPostsCount = allPosts.filter(p => hasTaxonomyTerm(p.categories, term.name)).length;
    const totalPages = Math.ceil(termPostsCount / postsPerPage);
    for (let i = 2; i <= totalPages; i++) {
      paths.push({ category: encodeURIComponent(term.name), pageNumber: i.toString() });
    }
  }
  return paths;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; pageNumber: string }>;
}): Promise<Metadata> {
  const admin = await isAdmin();
  const { category } = await params;
  const decodedCategory = decodeURIComponent(category);
  const term = findTaxonomyTerm(getCategories(admin), decodedCategory);
  return { title: term?.name ?? decodedCategory };
}

export default async function CategoryPaginatedPage({
  params,
}: {
  params: Promise<{ category: string; pageNumber: string }>;
}) {
  const admin = await isAdmin();
  const { category, pageNumber } = await params;
  const decoded = decodeURIComponent(category);
  const allTerms = getCategories(admin);
  const term = findTaxonomyTerm(allTerms, decoded);
  if (!term) notFound();
  
  const currentPage = Math.max(1, parseInt(pageNumber, 10));
  const basePath = `/categories/${category}`;
  
  const allPosts = (getAllPosts(admin)).filter((p) =>
    hasTaxonomyTerm(p.categories, decoded),
  );
  
  const postsPerPage = siteConfig.postsPerPage || 10;
  const totalPages = Math.ceil(allPosts.length / postsPerPage);
  const posts = allPosts.slice((currentPage - 1) * postsPerPage, currentPage * postsPerPage);
  return (
    <main id="main" className="archive">
      <h1>{term.name}</h1>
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
      <Pagination currentPage={currentPage} totalPages={totalPages} basePath={basePath} />
    </main>
  );
}
