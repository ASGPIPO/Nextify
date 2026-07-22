"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { TocItem } from "@/lib/toc";

const COMPACT_QUERY = "(max-width: 1599px)";
const SCROLLBAR_REVEAL_DELAY = 900;
const USER_FOLLOW_PAUSE = 1400;

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), max);
}

/**
 * TOC Behavior:
 * 1. Active highlight follows scroll
 * 2. Click smooth scrolls + pushState + mobile collapse
 * 3. Mobile collapse/expand toggle
 * 4. Auto scroll active link into view
 * 5. Pause active follow on manual TOC scroll
 * 6. Suppress programmatic scroll events
 * 7. Scrollbar auto-hide
 * 8. Responsive tabIndex
 */
export function TocSidebar({ toc }: { toc: TocItem[] }) {
  const sidebarRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const [open, setOpenState] = useState(false);
  const [activeId, setActiveId] = useState("");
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

  const activeIdRef = useRef("");
  const isInteractingRef = useRef(false);
  const lastUserScrollAtRef = useRef(0);
  const scrollbarTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const suppressCountRef = useRef(0);
  const tickingRef = useRef(false);



  function hasScrollableToc() {
    const nav = navRef.current;
    return !!nav && nav.scrollHeight > nav.clientHeight + 1;
  }
  function hideScrollbar() {
    clearTimeout(scrollbarTimerRef.current);
    scrollbarTimerRef.current = undefined;
    sidebarRef.current?.classList.remove("is-toc-scrolling");
  }
  function showScrollbar() {
    if (isCompact || !isInteractingRef.current || !hasScrollableToc()) return;
    sidebarRef.current?.classList.add("is-toc-scrolling");
    clearTimeout(scrollbarTimerRef.current);
    scrollbarTimerRef.current = setTimeout(hideScrollbar, SCROLLBAR_REVEAL_DELAY);
  }
  function setInteracting(next: boolean) {
    isInteractingRef.current = next;
    if (!next) hideScrollbar();
  }
  function syncInteraction() {
    const sb = sidebarRef.current;
    if (!sb) return;
    setInteracting(sb.matches(":hover") || sb.contains(document.activeElement));
  }
  function markUserScroll() {
    if (!isInteractingRef.current) return;
    lastUserScrollAtRef.current = performance.now();
    showScrollbar();
  }
  function shouldPauseFollow() {
    return (
      isInteractingRef.current &&
      performance.now() - lastUserScrollAtRef.current < USER_FOLLOW_PAUSE
    );
  }
  function suppressNext() {
    suppressCountRef.current += 1;
  }
  function consumeSuppressed() {
    if (suppressCountRef.current === 0) return false;
    suppressCountRef.current -= 1;
    return true;
  }

  function scrollActiveLinkIntoView(id: string) {
    const nav = navRef.current;
    if (isCompact || !nav || !hasScrollableToc() || shouldPauseFollow()) return;
    const link = nav.querySelector<HTMLAnchorElement>(
      `a[href="#${CSS.escape(id)}"]`,
    );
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
    const target = clamp(
      linkTop - (nav.clientHeight - linkRect.height) / 2,
      0,
      maxScroll,
    );
    if (Math.abs(target - nav.scrollTop) < 1) return;
    suppressNext();
    nav.scrollTop = target;
  }

  function setActive(id: string) {
    if (id === activeIdRef.current) {
      scrollActiveLinkIntoView(id);
      return;
    }
    activeIdRef.current = id;
    setActiveId(id);
    scrollActiveLinkIntoView(id);
  }

  function updateActive() {
    const sections = toc
      .map((t) => document.getElementById(t.id))
      .filter((el): el is HTMLElement => !!el);
    let current = sections.length > 0 ? sections[0].id : "";
    const line = Math.max(120, window.innerHeight * 0.18);
    for (const el of sections) {
      if (el.getBoundingClientRect().top <= line) current = el.id;
    }
    setActive(current);
  }

  function scheduleUpdate() {
    if (tickingRef.current) return;
    tickingRef.current = true;
    requestAnimationFrame(() => {
      updateActive();
      tickingRef.current = false;
    });
  }

  useEffect(() => {
    const sb = sidebarRef.current;
    const nav = navRef.current;
    if (!sb || !nav) return;

    const onMouseEnter = () => setInteracting(true);
    const onMouseLeave = () => setTimeout(syncInteraction, 0);
    const onFocusIn = () => setInteracting(true);
    const onFocusOut = () => setTimeout(syncInteraction, 0);
    const onWheel = () => {
      if (isCompact || !hasScrollableToc()) return;
      setInteracting(true);
      markUserScroll();
    };
    const onNavScroll = () => {
      if (isCompact || consumeSuppressed()) return;
      markUserScroll();
    };

    sb.addEventListener("mouseenter", onMouseEnter);
    sb.addEventListener("mouseleave", onMouseLeave);
    sb.addEventListener("focusin", onFocusIn);
    sb.addEventListener("focusout", onFocusOut);
    nav.addEventListener("wheel", onWheel, { passive: true });
    nav.addEventListener("scroll", onNavScroll, { passive: true });
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);

    updateActive();

    return () => {
      sb.removeEventListener("mouseenter", onMouseEnter);
      sb.removeEventListener("mouseleave", onMouseLeave);
      sb.removeEventListener("focusin", onFocusIn);
      sb.removeEventListener("focusout", onFocusOut);
      nav.removeEventListener("wheel", onWheel);
      nav.removeEventListener("scroll", onNavScroll);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      clearTimeout(scrollbarTimerRef.current);
    };
  }, [toc, isCompact]);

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
    // Delay binding by 100ms to prevent accidental immediate close
    const timer = setTimeout(() => {
      attached = true;
    }, 100);

    const onWindowScroll = () => {
      if (attached) {
        setOpenState(false);
      }
    };

    // Bind on window to capture body scroll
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
          interface TocNode extends TocItem {
            children: TocNode[];
          }
          
          const root: TocNode[] = [];
          const stack: TocNode[] = [];
          
          for (const item of toc) {
            const node = { ...item, children: [] };
            while (stack.length > 0 && stack[stack.length - 1].depth >= node.depth) {
              stack.pop();
            }
            if (stack.length > 0) {
              stack[stack.length - 1].children.push(node);
            } else {
              root.push(node);
            }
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
