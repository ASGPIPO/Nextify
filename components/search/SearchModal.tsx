"use client";
import { useCallback, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { buildSearchResultLayout } from "./result-layout";
import { SEARCH_GOTO_EVENT, isDismissEscape, searchDestination, type SearchGotoDetail } from "./search-navigation";
import { SearchResults } from "./SearchResults";
import { usePostSearch } from "./usePostSearch";

export function SearchModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  /** Slugs whose "+N more sections" toggle is expanded (per-article state). */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLUListElement>(null);
  /** Slug whose expansion was just toggled — selection re-anchors to its row. */
  const pendingToggleSlug = useRef<string | null>(null);

  const resetResultView = useCallback(() => {
    setSelectedIdx(0);
    setShowAll(false);
    setExpanded(new Set());
  }, []);
  const { query, updateQuery, view } = usePostSearch(open, resetResultView);

  // Handle hotkeys
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(prev => !prev);
      }
      if (isDismissEscape(e)) setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Focus & reset state
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
    setShowAll(false);
    setExpanded(new Set());
  }, [open]);

  // Auto-scroll selected item
  useEffect(() => {
    const list = resultsRef.current;
    if (!list) return;
    list.querySelector<HTMLElement>(".search-result.active, .search-more.active")?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx]);

  // Flatten the visible rows (article row + its hit sections) for keyboard nav,
  // in exactly the order rendered below — expanded articles contribute all of
  // their hit sections, and the flat indices are recomputed on every change.
  const layout = buildSearchResultLayout(view.status === "results" ? view.aggregation.articles : [], {
    showAll,
    expanded,
  });
  const { renderGroups, navItems } = layout;
  // Keep the keyboard selection inside the flat list when it shrinks (e.g.
  // collapsing an expanded article), so Enter can never fire on a stale index.
  useEffect(() => {
    setSelectedIdx(i => Math.min(i, Math.max(0, navItems.length - 1)));
  }, [navItems.length]);
  // After a keyboard toggle the flat list grows/shrinks and the toggle's own
  // index shifts (expanded sections insert BEFORE it). Re-anchor selection onto
  // the toggled article's row so the highlight doesn't jump to an inserted
  // section or fall off the end on collapse.
  useEffect(() => {
    if (!pendingToggleSlug.current) return;
    const g = renderGroups.find(x => x.article.slug === pendingToggleSlug.current);
    pendingToggleSlug.current = null;
    if (!g) return;
    setSelectedIdx(g.toggleNavIdx ?? g.articleNavIdx);
  }, [renderGroups]);
  /** Toggle one article's "+N more sections" expansion (click or Enter). */
  function toggleExpanded(slug: string) {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
    pendingToggleSlug.current = slug;
    // Keep the keyboard flow in the input (arrow keys / Enter live there).
    inputRef.current?.focus();
  }

  function goTo(slug: string, anchor?: string) {
    setOpen(false);
    const { href, detail } = searchDestination(slug, anchor, query);
    // SearchLanding also needs a signal when only the hash changes.
    window.dispatchEvent(new CustomEvent<SearchGotoDetail>(SEARCH_GOTO_EVENT, { detail }));
    router.push(href);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    // Ignore IME composition
    if (e.nativeEvent.isComposing || navItems.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setSelectedIdx(i => Math.min(i + 1, navItems.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSelectedIdx(i => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") {
      const item = navItems[selectedIdx];
      if (item) {
        e.preventDefault();
        if (item.kind === "sections-toggle") toggleExpanded(item.slug);
        else if (item.kind === "show-more") setShowAll(true);
        else if (item.article) goTo(item.article.slug, item.kind === "section" ? item.section.anchor : undefined);
      }
    }
  }

  return (
    <>
      {open && (
        <div
          className="search-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Search posts"
          onPointerDown={e => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="search-dialog">
            <div className="search-input-row">
              <svg className="search-icon" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                ref={inputRef}
                value={query}
                onChange={e => updateQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search posts..."
                className="search-input"
                aria-label="Search posts"
                type="text"
              />
            </div>

            <SearchResults
              resultsRef={resultsRef}
              layout={layout}
              query={query}
              view={view}
              selectedIdx={selectedIdx}
              onNavigate={goTo}
              onSelect={setSelectedIdx}
              onToggleSections={toggleExpanded}
              onShowAll={() => setShowAll(true)}
            />

            <div className="search-footer">
              <span className="search-hint"><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
              <span className="search-hint"><kbd>↵</kbd> Select</span>
              <span className="search-hint"><kbd>Esc</kbd> Close</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
