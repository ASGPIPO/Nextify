import Link from "next/link";
import type { Post } from "@/lib/content-types";
import { formatDate, readingTime } from "@/lib/format";
import { postPath, taxonomyPath } from "@/lib/routes";
import { taxonomySlug } from "@/lib/taxonomy";
import { TocSidebar } from "./TocSidebar";
import { CodeCopyWrapper } from "./CodeCopyWrapper";
import { ImageViewer } from "./ImageViewer";
import { BackToTop } from "./BackToTop";
import { MermaidRenderer } from "./MermaidRenderer";
import { CalendarIcon, WordsIcon, ClockIcon } from "@/components/icons";
import { HashScroll } from "./HashScroll";
import { SearchLanding } from "@/components/search/SearchLanding";
import "./content.css";
import "./post.css";
import "./toc-sidebar.css";
import dynamic from "next/dynamic";

const MathStyles = dynamic(() => import("./MathStyles").then((mod) => mod.MathStyles));

export function PostLayout({ post, pathSlug }: { post: Post; pathSlug: string }) {
  const { html, next, prev, toc, words } = post;
  const readingMins = readingTime(words);
  return (
    <main id="main" className="post">
      <HashScroll key={pathSlug} />
      <SearchLanding key={`landing-${pathSlug}`} />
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
              href={taxonomyPath("tags", taxonomySlug(t))}
            >
              #{t}
            </Link>
          ))}
        </div>
      )}

      {toc.length > 0 && <TocSidebar toc={toc} />}

      {/* Load KaTeX CSS dynamically only if the post contains math */}
      {post.hasMath && <MathStyles />}

      <CodeCopyWrapper>
        <article
          className={post.numbered ? "content numbered-subtitles" : "content"}
          dangerouslySetInnerHTML={{ __html: html }}
          suppressHydrationWarning
        />
      </CodeCopyWrapper>

      {post.modifiedAt && new Date(post.modifiedAt) > new Date(post.date) &&
        formatDate(post.modifiedAt) !== formatDate(post.date) && (
        <p className="post-modified">
          Updated <time dateTime={post.modifiedAt}>{formatDate(post.modifiedAt)}</time>
        </p>
      )}

      <BackToTop />
      <ImageViewer key={`viewer-${pathSlug}`} />
      <MermaidRenderer key={`mermaid-${pathSlug}`} />

      <div className="paginator">
        {prev ? (
          <Link
            className="link"
            href={postPath(prev.slug)}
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
            href={postPath(next.slug)}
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
