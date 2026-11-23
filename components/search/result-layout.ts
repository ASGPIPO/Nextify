import type { ArticleMatch, SectionMatch } from "@/lib/search/aggregate";

/** Articles shown before the "Show more" expander. */
export const ARTICLE_LIMIT = 24;
/** Hit sections listed under one article row before "+N more sections" expansion. */
export const SECTIONS_PER_ARTICLE = 3;

/** One keyboard-navigable row: the article itself or one of its hit sections. */
export type NavItem =
  | { kind: "article"; article: ArticleMatch; section?: undefined }
  | { kind: "section"; article: ArticleMatch; section: SectionMatch }
  | { kind: "sections-toggle"; slug: string; article?: undefined; section?: undefined }
  | { kind: "show-more"; article?: undefined; section?: undefined };

/** One hit section row under an article, with its flat navigation index. */
export interface SectionRow {
  section: SectionMatch;
  navIdx: number;
}

/** Everything needed to render one article block (article row + section rows). */
export interface RenderGroup {
  article: ArticleMatch;
  articleNavIdx: number;
  toggleNavIdx: number | null;
  sections: SectionRow[];
  hiddenSections: number;
}

export interface SearchResultLayout {
  renderGroups: RenderGroup[];
  navItems: NavItem[];
  hasMore: boolean;
}

/** Build the result groups and their keyboard navigation order together. */
export function buildSearchResultLayout(
  articles: ArticleMatch[],
  opts: { showAll: boolean; expanded: ReadonlySet<string> },
): SearchResultLayout {
  const visible = opts.showAll ? articles : articles.slice(0, ARTICLE_LIMIT);
  const navItems: NavItem[] = [];
  const renderGroups: RenderGroup[] = visible.map(article => {
    const shown = opts.expanded.has(article.slug)
      ? article.sections
      : article.sections.slice(0, SECTIONS_PER_ARTICLE);
    const articleNavIdx = navItems.length;
    navItems.push({ kind: "article", article });
    const sections = shown.map(section => {
      const navIdx = navItems.length;
      navItems.push({ kind: "section", article, section });
      return { section, navIdx };
    });
    // The "+N more sections" toggle is a keyboard-navigable row too: Enter on
    // it expands/collapses (same as clicking). Rendered after the section list.
    const hasToggle = article.sections.length > SECTIONS_PER_ARTICLE;
    const toggleNavIdx = hasToggle ? navItems.length : null;
    if (hasToggle) navItems.push({ kind: "sections-toggle", slug: article.slug });
    return {
      article,
      articleNavIdx,
      toggleNavIdx,
      sections,
      hiddenSections: article.sections.length - shown.length,
    };
  });
  const hasMore = articles.length > visible.length;
  if (hasMore) navItems.push({ kind: "show-more" });
  return {
    renderGroups,
    navItems,
    hasMore,
  };
}
