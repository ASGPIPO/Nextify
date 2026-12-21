import type { Ref } from "react";
import { withBasePath } from "@/lib/routes";
import { highlight, makeSnippet } from "@/lib/search/highlight";
import type { SearchResultLayout } from "./result-layout";
import { searchDestination } from "./search-navigation";
import type { SearchView } from "./usePostSearch";

const statusMessages = {
  prompt: "Enter at least 2 characters to start searching.",
  loading: "Loading search…",
  unavailable: "Search is unavailable right now.",
  searching: "Searching…",
  empty: "No related posts found.",
};

interface SearchResultsProps {
  resultsRef: Ref<HTMLUListElement>;
  layout: SearchResultLayout;
  query: string;
  view: SearchView;
  selectedIdx: number;
  onNavigate: (slug: string, anchor?: string) => void;
  onSelect: (idx: number) => void;
  onToggleSections: (slug: string) => void;
  onShowAll: () => void;
}

export function SearchResults({
  resultsRef,
  layout: { renderGroups, navItems, hasMore },
  query,
  view,
  selectedIdx,
  onNavigate,
  onSelect,
  onToggleSections,
  onShowAll,
}: SearchResultsProps) {
  if (view.status !== "results") {
    return (
      <ul ref={resultsRef} className="search-results">
        <li className="search-empty">{statusMessages[view.status]}</li>
      </ul>
    );
  }

  const { aggregation } = view;
  const showMoreIdx = navItems.length - 1;
  return (
    <ul ref={resultsRef} className="search-results">
      <li className="search-count" aria-live="polite">
        {aggregation.totalHits} matches · {aggregation.totalArticles} {aggregation.totalArticles === 1 ? "article" : "articles"}
        {aggregation.mode === "or" ? " · broad match" : ""}
      </li>
      {renderGroups.map(({ article, articleNavIdx, sections: shownSections, hiddenSections, toggleNavIdx }) => (
        <li key={article.slug} className="search-article" data-slug={article.slug}>
          <a
            href={withBasePath(searchDestination(article.slug, undefined, query).href)}
            className={`search-result${articleNavIdx === selectedIdx ? " active" : ""}`}
            onClick={e => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              onNavigate(article.slug);
            }}
            onMouseEnter={() => onSelect(articleNavIdx)}
          >
            <span className="search-result-title" dangerouslySetInnerHTML={highlight(article.pageTitle, query)} />
          </a>
          {shownSections.length > 0 && (
            <ul className="search-sections">
              {shownSections.map(({ section, navIdx: sectionNavIdx }) => {
                const href = withBasePath(searchDestination(article.slug, section.anchor, query).href);
                const secondary = makeSnippet(section.body, query) ?? section.excerpt;
                return (
                  <li key={`${article.slug}#${section.anchor}`}>
                    <a
                      href={href}
                      className={`search-result${sectionNavIdx === selectedIdx ? " active" : ""}`}
                      onClick={e => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                        e.preventDefault();
                        onNavigate(article.slug, section.anchor);
                      }}
                      onMouseEnter={() => onSelect(sectionNavIdx)}
                    >
                      {section.heading ? (
                        <span className="search-result-heading">›&nbsp;<span dangerouslySetInnerHTML={highlight(section.heading, query)} /></span>
                      ) : null}
                      {secondary && (
                        <span className="search-result-excerpt" dangerouslySetInnerHTML={highlight(secondary, query)} />
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
          {toggleNavIdx !== null && (
            <button
              type="button"
              className={`search-more search-section-toggle${toggleNavIdx === selectedIdx ? " active" : ""}`}
              aria-expanded={hiddenSections === 0}
              onClick={() => onToggleSections(article.slug)}
              onMouseEnter={() => onSelect(toggleNavIdx)}
            >
              {hiddenSections === 0 ? "Show fewer sections" : `+${hiddenSections} more sections`}
            </button>
          )}
        </li>
      ))}
      {hasMore && (
        <li className="search-more-row">
          <button
            type="button"
            className={`search-more${showMoreIdx === selectedIdx ? " active" : ""}`}
            onClick={onShowAll}
            onMouseEnter={() => onSelect(showMoreIdx)}
          >
            Show more ({aggregation.articles.length - renderGroups.length} articles)
          </button>
        </li>
      )}
    </ul>
  );
}
