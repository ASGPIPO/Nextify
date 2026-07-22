import Link from "next/link";
import type { PostMeta } from "@/lib/content";
import type { TocItem } from "@/lib/toc";
import { formatDate } from "@/lib/format";
import { taxonomySlug } from "@/lib/taxonomy";
import { TocSidebar } from "./TocSidebar";
import { CodeCopyInjector } from "./CodeCopyInjector";
import { ImageViewer } from "./image-viewer";
import { BackToTop } from "./BackToTop";
import { MermaidRenderer } from "./MermaidRenderer";
import { CalendarIcon, WordsIcon, ClockIcon } from "./icons";
import dynamic from "next/dynamic";

const MathStyles = dynamic(() => import("./MathStyles").then((mod) => mod.MathStyles));

interface PostLayoutProps {
  post: { title: string; date: string; tags: string[]; hasMath?: boolean };
  words: number;
  readingMins: number;
  prev: PostMeta | null;
  next: PostMeta | null;
  toc: TocItem[];
  html: string;
}

/** Post layout */
export function PostLayout({
  post,
  words,
  readingMins,
  prev,
  next,
  toc,
  html,
}: PostLayoutProps) {
  return (
    <main id="main" className="post">
      <div className="post-heading">
        <h1 className="post-title">{post.title}</h1>
        <div className="publish-metadata">
          <CalendarIcon /> <time dateTime={new Date(post.date).toISOString()}>{formatDate(post.date)}</time>
          {" "}
          <span>
            <WordsIcon /> {words} words
          </span>
          {" "}
          <span>
            <ClockIcon /> ~{readingMins} {readingMins > 1 ? "mins" : "min"}
          </span>
        </div>
      </div>

      {post.tags.length > 0 && (
        <div className="post-tags">
          {post.tags.map((t) => (
            <Link
              key={t}
              className="link tag"
              href={`/tags/${encodeURIComponent(taxonomySlug(t))}/`}
            >
              #{t}
            </Link>
          ))}
        </div>
      )}

      {toc.length > 0 && <TocSidebar toc={toc} />}

      {/* Load KaTeX CSS dynamically only if the post contains math */}
      {post.hasMath && <MathStyles />}

      <article
        className="content numbered-subtitles"
        dangerouslySetInnerHTML={{ __html: html }}
      />

      <BackToTop />
      <CodeCopyInjector />
      <ImageViewer />
      <MermaidRenderer />

      <div className="paginator">
        {prev ? (
          <Link
            className="link"
            href={`/posts/${prev.slugSegments.join("/")}/`}
            title={prev.title}
          >
            ← {prev.title}
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
        {next ? (
          <Link
            className="link"
            href={`/posts/${next.slugSegments.join("/")}/`}
            title={next.title}
          >
            {next.title} →
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
      </div>
    </main>
  );
}
