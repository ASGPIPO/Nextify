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
import { HtmlCharts } from "./HtmlCharts";
import { CalendarIcon, WordsIcon, ClockIcon } from "@/components/icons";
import { HashScroll } from "./HashScroll";
import { SearchLanding } from "@/components/search/SearchLanding";
import "./content.css";
import "./post.css";
import "./toc-sidebar.css";
import dynamic from "next/dynamic";

const MathStyles = dynamic(() => import("./MathStyles").then((mod) => mod.MathStyles));

export function PostLayout({ post, pathSlug, uiAssets }: { post: Post; pathSlug: string; uiAssets: string }) {
  const { html, next, prev, toc, words } = post;
  const readingMins = readingTime(words);
  const tags = post.tags.filter((tag) => taxonomySlug(tag));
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

      {tags.length > 0 && (
        <div className="post-tags">
          {tags.map((t) => (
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

      {/* Load KaTeX CSS dynamically only if the post contains math */}
      {post.hasMath && <MathStyles />}

      <div className="post-body">
        {toc.length > 0 && <TocSidebar toc={toc} />}
        <CodeCopyWrapper>
          {post.hasCharts && <HtmlCharts key={pathSlug} assets={uiAssets} />}
          <article
            className={post.numbered ? "content numbered-subtitles" : "content"}
            dangerouslySetInnerHTML={{ __html: html }}
            suppressHydrationWarning
          />
        </CodeCopyWrapper>
      </div>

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
