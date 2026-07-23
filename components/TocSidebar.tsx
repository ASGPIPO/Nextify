"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { TocItem } from "@/lib/toc";

const COMPACT_QUERY = "(max-width: 1279px)";

/**
 * Offset for active TOC item calculation (px).
 * Determines early switching when scrolling down.
 */
const ACTIVATION_OFFSET = 80;

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), max);
}

interface TOCItemInfo {
  id: string;
  active: boolean;
  t: number;
  fallback: boolean;
}

export function TocSidebar({ toc }: { toc: TocItem[] }) {
  const sidebarRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const [open, setOpenState] = useState(false);
  const [activeId, setActiveId] = useState("");
  const activeIdRef = useRef("");

  const isCompact = useSyncExternalStore(
    (cb) => {
      if (typeof window === "undefined") return () => {};
      const mq = window.matchMedia(COMPACT_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => (typeof window !== "undefined" ? window.matchMedia(COMPACT_QUERY).matches : true),
    () => true
  );

  function hasScrollableToc() {
    const nav = navRef.current;
    return !!nav && nav.scrollHeight > nav.clientHeight + 1;
  }

  function scrollActiveLinkIntoView(id: string) {
    const nav = navRef.current;
    if (isCompact || !nav || !hasScrollableToc()) return;
    const link = nav.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(id)}"]`);
    if (!link) return;
    const navRect = nav.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    const linkTopInView = linkRect.top - navRect.top;
    const linkBottomInView = linkRect.bottom - navRect.top;
    const upperGuard = nav.clientHeight * 0.25;
    const lowerGuard = nav.clientHeight * 0.75;
    if (linkTopInView >= upperGuard && linkBottomInView <= lowerGuard) return;
    const linkTop = linkTopInView + nav.scrollTop;
    const maxScroll = nav.scrollHeight - nav.clientHeight;
    const target = clamp(linkTop - (nav.clientHeight - linkRect.height) / 2, 0, maxScroll);
    if (Math.abs(target - nav.scrollTop) < 1) return;
    nav.scrollTop = target;
  }

  // Find the active TOC item based on scroll position.
  useEffect(() => {
    if (toc.length === 0) return;

    let rafId = 0;

    const computeActive = () => {
      rafId = 0;
      let found = toc[0]?.id ?? "";
      for (const t of toc) {
        const el = document.getElementById(t.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= ACTIVATION_OFFSET) {
          found = t.id;
        } else {
          break;
        }
      }
      if (found && found !== activeIdRef.current) {
        activeIdRef.current = found;
        setActiveId(found);
        scrollActiveLinkIntoView(found);
      }
    };

    const schedule = () => {
      if (rafId) return; // Debounce frame
      rafId = requestAnimationFrame(computeActive);
    };

    computeActive(); // Init on mount
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("load", schedule); // Handle late layout shifts

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("load", schedule);
    };
  }, [toc]);

  // Tab Index for mobile toggle
  useEffect(() => {
    const t = toggleRef.current;
    if (!t) return;
    t.tabIndex = isCompact ? 0 : -1;
    t.setAttribute("aria-disabled", String(!isCompact));
  }, [isCompact]);

  // Auto collapse on mobile when scrolling body
  useEffect(() => {
    if (!isCompact || !open) return;
    let attached = false;
    const timer = setTimeout(() => { attached = true; }, 100);
    const onWindowScroll = () => { if (attached) setOpenState(false); };

    window.addEventListener("scroll", onWindowScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onWindowScroll);
    };
  }, [isCompact, open]);

  return (
    <aside
      ref={sidebarRef}
      className={`toc-sidebar${open ? " open" : ""}`}
      data-toc-sidebar
    >
      <button
        ref={toggleRef}
        type="button"
        className="toc-toggle"
        data-toc-toggle
        aria-expanded={isCompact ? open : true}
        aria-controls="TableOfContents"
        onClick={() => setOpenState((o) => !o)}
      >
        Table of Contents
      </button>
      <nav id="TableOfContents" ref={navRef}>
        {(() => {
          interface TocNode extends TocItem { children: TocNode[]; }
          const root: TocNode[] = [];
          const stack: TocNode[] = [];
          
          for (const item of toc) {
            const node = { ...item, children: [] };
            while (stack.length > 0 && stack[stack.length - 1].depth >= node.depth) {
              stack.pop();
            }
            if (stack.length > 0) stack[stack.length - 1].children.push(node);
            else root.push(node);
            stack.push(node);
          }

          const renderNodes = (nodes: TocNode[]) => {
            if (nodes.length === 0) return null;
            return (
              <ul>
                {nodes.map((node) => {
                  const isActive = activeId === node.id;
                  return (
                    <li key={node.id} className={isActive ? "active" : undefined}>
                      <a
                        href={`#${node.id}`}
                        className={isActive ? "active" : undefined}
                      >
                        {node.text}
                      </a>
                      {renderNodes(node.children)}
                    </li>
                  );
                })}
              </ul>
            );
          };

          return renderNodes(root);
        })()}
      </nav>
    </aside>
  );
}
