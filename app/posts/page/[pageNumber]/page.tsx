import Link from "next/link";
import type { Metadata } from "next";
import { getAllPosts, type PostMeta } from "@/lib/content";
import { formatDate, MONTHS } from "@/lib/format";

import { isAdmin } from "@/lib/auth";
import { SITE_URL } from "@/lib/site";
import { siteConfig } from "@/blog.config";
import { Pagination } from "@/components/Pagination";

export const metadata: Metadata = {
  title: "Blog",
  description: "All posts",
};

export async function generateStaticParams() {
  const allPosts = getAllPosts(false);
  const postsPerPage = siteConfig.postsPerPage || 10;
  const totalPages = Math.ceil(allPosts.length / postsPerPage);
  
  const paths = [];
  for (let i = 2; i <= totalPages; i++) {
    paths.push({ pageNumber: i.toString() });
  }
  return paths;
}

function formatMonth(ym: string): string {
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

function groupByMonth(posts: PostMeta[]): Map<string, PostMeta[]> {
  const groups = new Map<string, PostMeta[]>();
  for (const p of posts) {
    const month = p.date.slice(0, 7); // YYYY-MM
    const arr = groups.get(month);
    if (arr) arr.push(p);
    else groups.set(month, [p]);
  }
  return groups;
}

export default async function ArchivePaginatedPage({
  params,
}: {
  params: Promise<{ pageNumber: string }>;
}) {
  const { pageNumber } = await params;
  const currentPage = Math.max(1, parseInt(pageNumber, 10));
  
  const admin = await isAdmin();
  const allPosts = getAllPosts(admin);
  
  const postsPerPage = siteConfig.postsPerPage || 10;
  const totalPages = Math.ceil(allPosts.length / postsPerPage);
  const posts = allPosts.slice((currentPage - 1) * postsPerPage, currentPage * postsPerPage);
  
  const groups = groupByMonth(posts);
  const months = [...groups.keys()].sort((a, b) => b.localeCompare(a));

  return (
    <main id="main" className="archive">
      <div id="searchbox">
        <form method="get" target="_blank" action="https://duckduckgo.com/">
          <input type="hidden" name="sites" value={`${SITE_URL}/`} />
          <input type="hidden" name="kf" value="-1" />
          <input type="hidden" name="kh" value="1" />
          <input type="hidden" name="kae" value="d" />
          <input type="hidden" name="k1" value="-1" />
          <input
            type="text"
            name="q"
            placeholder="Search…"
            aria-label="Search on DuckDuckGo"
          />
          <button type="submit" aria-label="Search">
            <svg
              aria-hidden="true"
              height="1rem"
              viewBox="0 0 16 16"
              width="1rem"
              fill="currentColor"
            >
              <path d="M10.68 11.74a6 6 0 0 1-7.922-8.982 6 6 0 0 1 8.982 7.922l3.04 3.04a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215ZM11.5 7a4.499 4.499 0 1 0-8.997 0A4.499 4.499 0 0 0 11.5 7Z" />
            </svg>
          </button>
        </form>
      </div>

      {months.map((month) => (
        <div className="post-group" key={month}>
          <h3>{formatMonth(month)}</h3>
          <ul>
            {groups.get(month)!.map((p) => (
              <li key={p.slug}>
                <Link
                  className="link"
                  href={`/posts/${p.slugSegments.join("/")}/`}
                >
                  {p.title}
                </Link>
                <time dateTime={new Date(p.date).toISOString()}>{formatDate(p.date)}</time>
              </li>
            ))}
          </ul>
        </div>
      ))}
      
      <Pagination currentPage={currentPage} totalPages={totalPages} basePath="/posts" />
    </main>
  );
}
