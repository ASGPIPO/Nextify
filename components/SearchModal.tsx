"use client";
import type MiniSearch from "minisearch";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";

interface SearchResult {
  pageTitle: string;
  heading?: string;
  slug: string;
  excerpt: string;
  body?: string;
  anchor?: string;
}

import { highlight, makeSnippet, searchOptions } from "../lib/search-utils";
export function SearchModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const indexRef = useRef<MiniSearch<SearchResult> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLUListElement>(null);

  // Handle hotkeys
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(prev => !prev);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Lazy load search index
  useEffect(() => {
    if (!open || indexRef.current) return;
    Promise.all([
      fetch("/search-index.json").then(r => r.text()),
      import("minisearch").then(mod => mod.default)
    ]).then(([rawText, MiniSearchClass]) => {
      const idx = MiniSearchClass.loadJSON(rawText, searchOptions);
      indexRef.current = idx as unknown as MiniSearch<SearchResult>;
    });
  }, [open]);

  // Debounced search
  useEffect(() => {
    if (!indexRef.current || query.trim().length < 2) { setResults([]); return; }
    const timer = setTimeout(() => {
      const idx = indexRef.current!;
      // AND first for precision; fall back to OR when AND is too sparse (multi-keyword recall).
      let all = idx.search(query, { combineWith: "AND" }) as unknown as SearchResult[];
      if (all.length < 3) all = idx.search(query, { combineWith: "OR" }) as unknown as SearchResult[];
      // Cap 2 sections per slug so one article can't dominate, then take the top 8.
      const perSlug = new Map<string, number>();
      const res = all.filter(r => {
        const n = perSlug.get(r.slug) ?? 0;
        if (n >= 2) return false;
        perSlug.set(r.slug, n + 1);
        return true;
      }).slice(0, 8);
      setResults(res);
      setSelectedIdx(0);
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  // Focus & reset state
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
    setQuery("");
    setResults([]);
  }, [open]);

  // Auto-scroll selected item
  useEffect(() => {
    const list = resultsRef.current;
    if (!list) return;
    list.querySelector<HTMLElement>(".search-result.active")?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx]);

  function goTo(slug: string, anchor?: string) {
    setOpen(false);
    router.push(anchor ? `/posts/${slug}/#${anchor}` : `/posts/${slug}/`);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    // Ignore IME composition
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setSelectedIdx(i => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSelectedIdx(i => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && results[selectedIdx]) { e.preventDefault(); goTo(results[selectedIdx].slug, results[selectedIdx].anchor); }
  }

  return (
    <>
      {open && (
        <div className="search-backdrop" role="dialog" aria-modal="true" aria-label="Search posts" onClick={() => setOpen(false)}>
          <div className="search-dialog" onClick={e => e.stopPropagation()}>
            <div className="search-input-row">
              <svg className="search-icon" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                ref={inputRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search posts..."
                className="search-input"
                aria-label="Search posts"
                type="text"
              />
            </div>

            <ul ref={resultsRef} className="search-results">
              {results.map((r, i) => {
                const href = r.anchor ? `/posts/${r.slug}/#${r.anchor}` : `/posts/${r.slug}/`;
                // Show match context or excerpt
                const secondary = makeSnippet(r.body ?? "", query) ?? r.excerpt;
                return (
                  <li key={`${r.slug}#${r.anchor ?? ""}`}>
                    <a
                      href={href}
                      className={`search-result${i === selectedIdx ? " active" : ""}`}
                      onClick={e => {
                        // Handle native click modifiers
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                        e.preventDefault();
                        goTo(r.slug, r.anchor);
                      }}
                      onMouseEnter={() => setSelectedIdx(i)}
                    >
                      <span className="search-result-title" dangerouslySetInnerHTML={highlight(r.pageTitle, query)} />
                      {r.anchor && r.heading ? (
                        <span className="search-result-heading">›&nbsp;<span dangerouslySetInnerHTML={highlight(r.heading, query)} /></span>
                      ) : null}
                      {secondary && (
                        <span className="search-result-excerpt" dangerouslySetInnerHTML={highlight(secondary, query)} />
                      )}
                    </a>
                  </li>
                );
              })}
              {query.trim().length >= 2 && results.length === 0 && (
                <li className="search-empty">No related posts found.</li>
              )}
              {query.trim().length < 2 && (
                <li className="search-empty">Enter at least 2 characters to start searching.</li>
              )}
            </ul>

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
