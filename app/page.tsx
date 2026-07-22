import { Sidebar } from "@/components/Sidebar";
import { getIndexHtml, getAllPosts } from "@/lib/content";
import { isAdmin } from "@/lib/auth";
import Link from "next/link";
import { formatDate } from "@/lib/format";



export default async function Home() {
  const html = getIndexHtml();
  const admin = await isAdmin();
  const posts = getAllPosts(admin);
  const recentPosts = posts.slice(0, 5);

  const parts = html.split('<p><em>RECENT_POSTS_PLACEHOLDER</em></p>');

  const recentPostsBlock = (
    <div className="recent-posts">
      <ul>
        {recentPosts.map((p) => (
          <li key={p.slug}>
            <Link href={`/posts/${p.slugSegments.join("/")}/`}>{p.title}</Link>
            <time dateTime={new Date(p.date).toISOString()} style={{ color: "var(--fg4)" }}>— {formatDate(p.date)}</time>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <main className="grid-container">
      <div id="content" className="index">
        {parts.length === 2 ? (
          <>
            <div dangerouslySetInnerHTML={{ __html: parts[0] }} />
            {recentPostsBlock}
            <div dangerouslySetInnerHTML={{ __html: parts[1] }} />
          </>
        ) : (
          <div dangerouslySetInnerHTML={{ __html: html }} />
        )}
      </div>
      <Sidebar />
    </main>
  );
}
