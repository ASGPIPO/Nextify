import Link from "next/link";
import type { PostMeta } from "@/lib/content-types";
import { formatDate, MONTHS } from "@/lib/format";
import { POSTS_PATH, postPath } from "@/lib/routes";
import { SITE_URL } from "@/lib/site";
import { Pagination } from "./Pagination";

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

/** A single archive entry: post link + date. */
function ArchiveListItem({ post }: { post: PostMeta }) {
  return (
    <li className="post-list-entry">
      <Link className="link" href={postPath(post.slug)}>
        {post.title}
      </Link>
      <time dateTime={new Date(post.date).toISOString()}>{formatDate(post.date)}</time>
    </li>
  );
}

/** DuckDuckGo site search box shown on the posts archive. */
function ArchiveSearchBox() {
  return (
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
  );
}

interface ArchiveListProps {
  posts: PostMeta[];
  currentPage: number;
  totalPages: number;
}

interface TaxonomyArchiveListProps extends ArchiveListProps {
  heading: string;
  basePath: string;
}

/** Posts archive: search box + posts grouped by month + pagination. */
export function ArchiveList({ posts, currentPage, totalPages }: ArchiveListProps) {
  const groups = groupByMonth(posts);
  const months = [...groups.keys()].sort((a, b) => b.localeCompare(a));

  return (
    <main id="main" className="archive">
      <ArchiveSearchBox />
      {months.map((month) => (
        <div className="post-group" key={month}>
          <h3>{formatMonth(month)}</h3>
          <ul>
            {groups.get(month)!.map((p) => (
              <ArchiveListItem key={p.slug} post={p} />
            ))}
          </ul>
        </div>
      ))}
      <Pagination currentPage={currentPage} totalPages={totalPages} basePath={POSTS_PATH} />
    </main>
  );
}

/** Category/tag archive: heading + flat post list + pagination. */
export function TaxonomyArchiveList({
  heading,
  posts,
  currentPage,
  totalPages,
  basePath,
}: TaxonomyArchiveListProps) {
  return (
    <main id="main" className="archive">
      <h1>{heading}</h1>
      <div className="post-group">
        <ul>
          {posts.map((p) => (
            <ArchiveListItem key={p.slug} post={p} />
          ))}
        </ul>
      </div>
      <Pagination currentPage={currentPage} totalPages={totalPages} basePath={basePath} />
    </main>
  );
}
