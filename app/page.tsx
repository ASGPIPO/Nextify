import { Sidebar } from "@/components/Sidebar";
import { getIndexHtmls, getAllPosts } from "@/lib/content";
import { isAdmin } from "@/lib/auth";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import "@/styles/index.css";



export default async function Home() {
  const { top, bottom } = getIndexHtmls();
  const admin = await isAdmin();
  const posts = getAllPosts(admin);
  const recentPosts = posts.slice(0, 5);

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
        {bottom ? (
          <>
            <div dangerouslySetInnerHTML={{ __html: top }} />
            {recentPostsBlock}
            <div dangerouslySetInnerHTML={{ __html: bottom }} />
          </>
        ) : (
          <div dangerouslySetInnerHTML={{ __html: top }} />
        )}
      </div>
      <Sidebar />
    </main>
  );
}
