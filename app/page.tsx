import { TaxonomySidebar } from "@/components/archive/TaxonomySidebar";
import { getRequestContent, homeContent } from "@/lib/server/content";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import { postPath } from "@/lib/routes";
import "./home.css";
export default async function Home() {
  const { topHtml, bottomHtml } = homeContent;
  const content = await getRequestContent();
  const recentPosts = content.posts.slice(0, 5);

  const recentPostsBlock = (
    <div className="recent-posts">
      <ul>
        {recentPosts.map((p) => (
          <li key={p.slug}>
            <span className="post-list-entry">
              <Link href={postPath(p.slug)}>{p.title}</Link>
              <time dateTime={new Date(p.date).toISOString()}>— {formatDate(p.date)}</time>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <main className="grid-container">
      <div id="content" className="index">
        {bottomHtml ? (
          <>
            <div dangerouslySetInnerHTML={{ __html: topHtml }} />
            {recentPostsBlock}
            <div dangerouslySetInnerHTML={{ __html: bottomHtml }} />
          </>
        ) : (
          <div dangerouslySetInnerHTML={{ __html: topHtml }} />
        )}
      </div>
      <TaxonomySidebar terms={content.terms} />
    </main>
  );
}
