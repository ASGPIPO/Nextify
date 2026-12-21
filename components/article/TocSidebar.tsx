"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { TocItem } from "@/lib/toc";

const COMPACT_QUERY = "(width < 80em)";

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), max);
}

export function TocSidebar({ toc }: { toc: TocItem[] }) {
  const sidebarRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const [open, setOpenState] = useState(false);
  const [activeId, setActiveId] = useState("");
  const activeIndex = toc.findIndex((item) => item.id === activeId);
  const activeIdRef = useRef("");
  const lockedIdRef = useRef<string | null>(null);
  const lockTimerRef = useRef<number | null>(null);
  const scheduleRef = useRef<() => void>(() => {});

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

  const scrollActiveLinkIntoView = useCallback((id: string) => {
    const nav = navRef.current;
    if (isCompact || !nav || !hasScrollableToc()) return;
    const link = nav.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(id)}"]`);
    if (!link) return;
    const navRect = nav.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    const zoom = nav.currentCSSZoom || 1;
    const linkTopInView = (linkRect.top - navRect.top) / zoom;
    const linkBottomInView = (linkRect.bottom - navRect.top) / zoom;
    // Keep nearby entries still and only scroll far enough to reveal the active one.
    const inset = nav.clientHeight * 0.15;
    const delta = linkTopInView < inset
      ? linkTopInView - inset
      : Math.max(0, linkBottomInView - nav.clientHeight + inset);
    const maxScroll = nav.scrollHeight - nav.clientHeight;
    const target = clamp(nav.scrollTop + delta, 0, maxScroll);
    if (Math.abs(target - nav.scrollTop) < 1) return;
    nav.scrollTop = target;
  }, [isCompact]);

  function clearActiveLock() {
    lockedIdRef.current = null;
    if (lockTimerRef.current !== null) {
      window.clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
  }

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    let frame = 0;
    const updateIndicator = () => {
      frame = 0;
      const link = activeId
        ? nav.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(activeId)}"]`)
        : null;
      if (!link) {
        nav.removeAttribute("data-toc-indicator-ready");
        nav.style.removeProperty("--toc-indicator-x");
        nav.style.removeProperty("--toc-indicator-y");
        nav.style.removeProperty("--toc-indicator-height");
        nav.style.removeProperty("--toc-indicator-width");
        return;
      }

      const navRect = nav.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      const height = linkRect.height / (nav.currentCSSZoom || 1);
      // The compact TOC is display:none until opened. Skip hidden geometry so
      // the indicator cannot animate from stale coordinates when it reappears.
      if (height <= 0) {
        nav.removeAttribute("data-toc-indicator-ready");
        return;
      }

      const zoom = nav.currentCSSZoom || 1;
      const dpr = window.devicePixelRatio || 1;
      // Fractional X positions under `body { zoom: 1.2 }` rasterize a 2px bar
      // as 2px on one TOC level and 3px on another. Snap it to the device pixel
      // grid and compensate for zoom so its rested thickness stays uniform.
      const navContentLeft = navRect.left + nav.clientLeft * zoom;
      // A scroll container clips its overflow at the padding edge. Keep the
      // root-level indicator on the first intact device pixel inside that edge
      // instead of letting the edge shave off half of the bar.
      const snappedLeftPhysical = Math.max(
        Math.round(linkRect.left * dpr),
        Math.ceil(navContentLeft * dpr),
      );
      const snappedLeft = snappedLeftPhysical / dpr;
      const x = (snappedLeft - navContentLeft) / zoom;
      const width = Math.max(1, Math.round(2 * dpr)) / (zoom * dpr);
      const y = (linkRect.top - navRect.top) / zoom - nav.clientTop + nav.scrollTop;
      nav.style.setProperty("--toc-indicator-x", `${x}px`);
      nav.style.setProperty("--toc-indicator-y", `${y}px`);
      nav.style.setProperty("--toc-indicator-height", `${height}px`);
      nav.style.setProperty("--toc-indicator-width", `${width}px`);
      nav.setAttribute("data-toc-indicator-ready", "");
    };
    const scheduleIndicator = () => {
      if (frame) return;
      frame = requestAnimationFrame(updateIndicator);
    };

    updateIndicator();
    const observer = new ResizeObserver(scheduleIndicator);
    observer.observe(nav);
    const link = activeId
      ? nav.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(activeId)}"]`)
      : null;
    if (link) observer.observe(link);
    window.addEventListener("resize", scheduleIndicator);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", scheduleIndicator);
    };
  }, [activeId, isCompact, open, toc]);

  function activateFromTocClick(id: string) {
    clearActiveLock();
    lockedIdRef.current = id;
    // scrollend releases the lock normally. Timers cover browsers or zero-distance
    // clicks where no scroll lifecycle event is emitted.
    lockTimerRef.current = window.setTimeout(() => {
      lockedIdRef.current = null;
      lockTimerRef.current = null;
      scheduleRef.current();
    }, 2500);

    if (activeIdRef.current !== id) {
      activeIdRef.current = id;
      setActiveId(id);
    }
    scrollActiveLinkIntoView(id);
    setOpenState(false);
  }

  useEffect(() => clearActiveLock, []);

  // Find the active TOC item based on scroll position.
  useEffect(() => {
    if (toc.length === 0) return;

    let rafId = 0;
    const heading = document.getElementById(toc[0].id);
    const article = heading?.closest("article");
    const margin = heading ? parseFloat(getComputedStyle(heading).scrollMarginTop) * (heading.currentCSSZoom || 1) : 0;

    const computeActive = () => {
      rafId = 0;
      // Each section spans from its heading to the next heading, including nested ones.
      const midpoint = (window.innerHeight + (isCompact ? margin : 0)) / 2;
      let found = toc[0]?.id ?? "";
      const lockedId = lockedIdRef.current;
      if (lockedId) {
        found = lockedId;
        const lockedTarget = document.getElementById(lockedId);
        const top = lockedTarget?.getBoundingClientRect().top;
        const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
        const endVisible = atBottom || (article && article.getBoundingClientRect().bottom <= window.innerHeight);
        if (top !== undefined && (Math.abs(top - margin) <= 2 || (top >= 0 && endVisible))) {
          clearActiveLock();
        }
      } else {
        for (const t of toc) {
          const el = document.getElementById(t.id);
          if (!el) continue;
          if (el.getBoundingClientRect().top > midpoint) break;
          found = t.id;
        }
        const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
        if (atBottom && window.scrollY > 0) found = toc[toc.length - 1].id;

        // An anchor can land at the top margin or stop short when the article ends.
        const target = location.hash && document.querySelector(":target");
        if (target && toc.some(t => t.id === target.id)) {
          const top = target.getBoundingClientRect().top;
          const endVisible = atBottom || (article && article.getBoundingClientRect().bottom <= window.innerHeight);
          if (Math.abs(top - margin) <= 2 || (top >= 0 && endVisible)) {
            found = target.id;
          }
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

    scheduleRef.current = schedule;
    const releaseLockOnInput = () => {
      if (!lockedIdRef.current) return;
      clearActiveLock();
      schedule();
    };
    const releaseLockOnKey = (event: KeyboardEvent) => {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) {
        releaseLockOnInput();
      }
    };
    // `scrollend` can belong to an unrelated scroll that was still settling
    // when the TOC link was clicked. Keep the target locked and let
    // computeActive release it only after the target reaches its destination.
    const reconcileAfterScrollEnd = () => {
      if (lockedIdRef.current) schedule();
    };

    computeActive(); // Init on mount
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("scrollend", reconcileAfterScrollEnd);
    window.addEventListener("wheel", releaseLockOnInput, { passive: true });
    window.addEventListener("touchstart", releaseLockOnInput, { passive: true });
    window.addEventListener("pointerdown", releaseLockOnInput, { capture: true, passive: true });
    window.addEventListener("keydown", releaseLockOnKey);
    window.addEventListener("hashchange", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("load", schedule); // Handle late layout shifts
    const observer = new ResizeObserver(schedule);
    if (article) observer.observe(article);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      scheduleRef.current = () => {};
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("scrollend", reconcileAfterScrollEnd);
      window.removeEventListener("wheel", releaseLockOnInput);
      window.removeEventListener("touchstart", releaseLockOnInput);
      window.removeEventListener("pointerdown", releaseLockOnInput, { capture: true });
      window.removeEventListener("keydown", releaseLockOnKey);
      window.removeEventListener("hashchange", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("load", schedule);
    };
  }, [toc, isCompact, scrollActiveLinkIntoView]);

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
          interface TocNode extends TocItem { children: TocNode[]; reached: boolean; }
          const root: TocNode[] = [];
          const stack: TocNode[] = [];
          
          for (const [index, item] of toc.entries()) {
            const node = { ...item, children: [], reached: index <= activeIndex };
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
                        data-reached={node.reached || undefined}
                        aria-current={isActive ? "location" : undefined}
                        onClick={(event) => {
                          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                            setOpenState(false);
                            return;
                          }
                          activateFromTocClick(node.id);
                        }}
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
